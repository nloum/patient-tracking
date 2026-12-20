from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum
from functools import lru_cache
from logging import getLogger
from os import environ
from typing import Literal
from uuid import UUID

from sqlalchemy import (
    ARRAY,
    BigInteger,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Identity,
    Index,
    Text,
    create_engine,
    delete,
    func,
    or_,
    select,
    text,
    tuple_,
)
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Mapped, Session, composite, declared_attr, mapped_column

from . import Base

logger = getLogger(__name__)
VALID_NAME = """(
    (given_names <> '' OR family_name <> '')
    AND given_names !~ '^[[:space:]]|[[:space:]]$'
    AND family_name !~ '^[[:space:]]|[[:space:]]$'
)"""
EMPTY_NAME = "given_names = '' AND family_name = ''"


class BloodType(StrEnum):
    A_POSITIVE = "A+"
    A_NEGATIVE = "A-"
    B_POSITIVE = "B+"
    B_NEGATIVE = "B-"
    AB_POSITIVE = "AB+"
    AB_NEGATIVE = "AB-"
    O_POSITIVE = "O+"
    O_NEGATIVE = "O-"


@dataclass(frozen=True)
class PatientProfileData:
    last_visit: date | None
    status: str
    blood_type: BloodType | None
    allergies: list[str]
    conditions: list[str]
    contact_email: str | None
    contact_phone: str | None
    address_line1: str | None
    address_line2: str | None
    address_city: str | None
    address_region: str | None
    address_postal_code: str | None
    address_country: str | None


@dataclass(frozen=True)
class PatientName:
    given_names: str
    family_name: str


class PatientColumns:
    given_names: Mapped[str] = mapped_column(Text, server_default="")
    family_name: Mapped[str] = mapped_column(Text, server_default="")

    @declared_attr
    def name(cls) -> Mapped[PatientName]:
        return composite(PatientName, "given_names", "family_name")

    last_visit: Mapped[date | None]
    status: Mapped[str] = mapped_column(Text, server_default="")
    blood_type: Mapped[BloodType | None] = mapped_column(
        Enum(
            BloodType,
            name="patient_blood_type",
            values_callable=lambda enum: [member.value for member in enum],
            validate_strings=True,
        )
    )
    allergies: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
    conditions: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'::text[]")
    )
    contact_email: Mapped[str | None] = mapped_column(Text)
    contact_phone: Mapped[str | None] = mapped_column(Text)
    address_line1: Mapped[str | None] = mapped_column(Text)
    address_line2: Mapped[str | None] = mapped_column(Text)
    address_city: Mapped[str | None] = mapped_column(Text)
    address_region: Mapped[str | None] = mapped_column(Text)
    address_postal_code: Mapped[str | None] = mapped_column(Text)
    address_country: Mapped[str | None] = mapped_column(Text)

    @declared_attr
    def profile(cls) -> Mapped[PatientProfileData]:
        return composite(
            PatientProfileData,
            "last_visit",
            "status",
            "blood_type",
            "allergies",
            "conditions",
            "contact_email",
            "contact_phone",
            "address_line1",
            "address_line2",
            "address_city",
            "address_region",
            "address_postal_code",
            "address_country",
        )


class Patient(PatientColumns, Base):
    __tablename__ = "patients"
    __table_args__ = (CheckConstraint(VALID_NAME, name="patients_name_present"),)

    id: Mapped[UUID] = mapped_column(primary_key=True)
    birth_date: Mapped[date]


@dataclass(frozen=True)
class PatientNoteData:
    id: UUID
    timestamp: datetime
    content: str


class PatientNote(Base):
    __tablename__ = "patient_notes"
    __table_args__ = (
        Index(
            "ix_patient_notes_patient_id_timestamp_id", "patient_id", "timestamp", "id"
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    patient_id: Mapped[UUID] = mapped_column(
        ForeignKey("patients.id", ondelete="CASCADE")
    )
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    content: Mapped[str] = mapped_column(Text)


class PatientSummaryCache(Base):
    __tablename__ = "patient_summary_cache"

    patient_id: Mapped[UUID] = mapped_column(
        ForeignKey("patients.id", ondelete="CASCADE"), primary_key=True
    )
    model: Mapped[str] = mapped_column(Text)
    narrative: Mapped[str] = mapped_column(Text)


class PatientCreatedRecord(PatientColumns, Base):
    __tablename__ = "patient_created_events"
    __table_args__ = (
        CheckConstraint(VALID_NAME, name="patient_created_events_name_present"),
    )

    patient_id: Mapped[UUID] = mapped_column(primary_key=True)
    birth_date: Mapped[date]


class PatientChangeRecord(PatientColumns, Base):
    __tablename__ = "patient_change_events"
    __table_args__ = (
        CheckConstraint(
            f"(kind = 'updated' AND birth_date IS NOT NULL AND {VALID_NAME}) OR "
            f"(kind = 'deleted' AND birth_date IS NULL AND {EMPTY_NAME})",
            name="patient_change_event_payload",
        ),
    )

    sequence: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    patient_id: Mapped[UUID] = mapped_column(
        ForeignKey("patient_created_events.patient_id"), index=True
    )
    kind: Mapped[str]
    birth_date: Mapped[date | None]


@dataclass(frozen=True)
class PatientData:
    id: UUID
    name: PatientName
    birth_date: date
    profile: PatientProfileData

    @classmethod
    def from_projection(cls, row: Patient) -> "PatientData":
        return cls(row.id, row.name, row.birth_date, row.profile)


@dataclass(frozen=True)
class PatientFilters:
    name: str = ""
    status: str = ""
    visit: Literal["any", "recorded", "unrecorded"] = "any"


PatientSortField = Literal["name", "last_visit", "status"]


@dataclass(frozen=True)
class PatientSort:
    field: PatientSortField
    descending: bool
    after_value: str | date | None
    after_given_names: str | None = None


class StorageUnavailable(Exception):
    pass


class PatientCreationIntegrityError(Exception):
    pass


@lru_cache(maxsize=1)
def engine(database_url: str):
    return create_engine(database_url, pool_pre_ping=True, hide_parameters=True)


def session() -> Session:
    database_url = environ.get("DATABASE_URL")
    if not database_url:
        raise StorageUnavailable
    return Session(engine(database_url))


def get_by_id(patient_id: UUID) -> PatientData | None:
    try:
        with session() as db:
            row = db.get(Patient, patient_id)
            if row is None:
                return None
            return PatientData.from_projection(row)
    except SQLAlchemyError:
        raise StorageUnavailable from None


def list_after(
    after: UUID | None,
    count: int,
    filters: PatientFilters,
    sort: PatientSort | None = None,
) -> list[PatientData]:
    query = select(Patient).limit(count)
    if sort is not None and sort.field == "name":
        family = func.lower(Patient.family_name)
        given = func.lower(Patient.given_names)
        query = (
            query.order_by(family.desc(), given.desc())
            if sort.descending
            else query.order_by(family.asc(), given.asc())
        )
        if after is not None:
            key = tuple_(family, given)
            anchor = tuple_(
                func.lower(sort.after_value), func.lower(sort.after_given_names)
            )
            beyond = key < anchor if sort.descending else key > anchor
            query = query.where(or_(beyond, (key == anchor) & (Patient.id > after)))
    elif sort is not None:
        if sort.field == "last_visit":
            column = Patient.last_visit
            anchor = sort.after_value
        else:
            column = func.lower(Patient.status)
            anchor = func.lower(sort.after_value)

        order = column.desc() if sort.descending else column.asc()
        query = query.order_by(order.nulls_last())
        if after is not None:
            if sort.after_value is None:
                query = query.where(column.is_(None), Patient.id > after)
            else:
                beyond = column < anchor if sort.descending else column > anchor
                query = query.where(
                    or_(
                        beyond,
                        (column == anchor) & (Patient.id > after),
                        column.is_(None),
                    )
                )
    elif after is not None:
        query = query.where(Patient.id > after)
    query = query.order_by(Patient.id)
    if filters.name:
        display_name = func.concat_ws(
            " ",
            func.nullif(Patient.given_names, ""),
            func.nullif(Patient.family_name, ""),
        )
        query = query.where(display_name.icontains(filters.name, autoescape=True))
    if filters.status:
        query = query.where(func.lower(Patient.status) == func.lower(filters.status))
    if filters.visit == "recorded":
        query = query.where(Patient.last_visit.is_not(None))
    elif filters.visit == "unrecorded":
        query = query.where(Patient.last_visit.is_(None))

    try:
        with session() as db:
            return [PatientData.from_projection(row) for row in db.scalars(query)]
    except SQLAlchemyError:
        raise StorageUnavailable from None


def record_creation(patient: PatientData) -> None:
    try:
        with session() as db, db.begin():
            db.add(
                PatientCreatedRecord(
                    patient_id=patient.id,
                    name=patient.name,
                    birth_date=patient.birth_date,
                    profile=patient.profile,
                )
            )
            db.flush()
            db.add(
                Patient(
                    id=patient.id,
                    name=patient.name,
                    birth_date=patient.birth_date,
                    profile=patient.profile,
                )
            )
    except IntegrityError as error:
        logger.error(
            "Patient creation failed a database integrity check (SQLSTATE %s).",
            getattr(error.orig, "sqlstate", None) or "unknown",
        )
        raise PatientCreationIntegrityError from None
    except SQLAlchemyError:
        raise StorageUnavailable from None


def record_update(updated: PatientData) -> bool:
    try:
        with session() as db, db.begin():
            patient = db.get(Patient, updated.id, with_for_update=True)
            if patient is None:
                return False
            db.add(
                PatientChangeRecord(
                    patient_id=updated.id,
                    kind="updated",
                    name=updated.name,
                    birth_date=updated.birth_date,
                    profile=updated.profile,
                )
            )
            patient.name = updated.name
            patient.birth_date = updated.birth_date
            patient.profile = updated.profile
            return True
    except SQLAlchemyError:
        raise StorageUnavailable from None


def record_deletion(patient_id: UUID) -> bool:
    try:
        with session() as db, db.begin():
            patient = db.get(Patient, patient_id, with_for_update=True)
            if patient is None:
                return False
            db.add(PatientChangeRecord(patient_id=patient_id, kind="deleted"))
            db.delete(patient)
            return True
    except SQLAlchemyError:
        raise StorageUnavailable from None


def insert_note(patient_id: UUID, note: PatientNoteData) -> bool:
    try:
        with session() as db, db.begin():
            patient = db.get(Patient, patient_id, with_for_update=True)
            if patient is None:
                return False
            db.add(
                PatientNote(
                    id=note.id,
                    patient_id=patient_id,
                    timestamp=note.timestamp,
                    content=note.content,
                )
            )
            invalidate_summary(db, patient_id)
            return True
    except SQLAlchemyError as error:
        logger.error(
            "Patient note creation failed (SQLSTATE %s).",
            getattr(getattr(error, "orig", None), "sqlstate", None) or "unknown",
        )
        raise StorageUnavailable from None


def list_notes(patient_id: UUID) -> list[PatientNoteData] | None:
    query = (
        select(PatientNote)
        .select_from(Patient)
        .outerjoin(PatientNote, PatientNote.patient_id == Patient.id)
        .where(Patient.id == patient_id)
        .order_by(PatientNote.timestamp.desc(), PatientNote.id.desc())
    )
    try:
        with session() as db:
            rows = db.scalars(query).all()
            if not rows:
                return None
            return [
                PatientNoteData(row.id, row.timestamp, row.content)
                for row in rows
                if row is not None
            ]
    except SQLAlchemyError:
        raise StorageUnavailable from None


def delete_note(patient_id: UUID, note_id: UUID) -> bool:
    statement = (
        delete(PatientNote)
        .where(PatientNote.patient_id == patient_id, PatientNote.id == note_id)
        .returning(PatientNote.id)
    )
    try:
        with session() as db, db.begin():
            if db.get(Patient, patient_id, with_for_update=True) is None:
                return False
            if db.scalar(statement) is None:
                return False
            invalidate_summary(db, patient_id)
            return True
    except SQLAlchemyError:
        raise StorageUnavailable from None


def invalidate_summary(db: Session, patient_id: UUID) -> None:
    db.execute(
        delete(PatientSummaryCache).where(PatientSummaryCache.patient_id == patient_id)
    )


def get_or_generate_summary(
    patient_id: UUID,
    cache_model: str,
    generate: Callable[[list[PatientNoteData]], str],
) -> tuple[PatientData, str | None] | None:
    snapshot = None
    narrative = None
    try:
        for attempt in range(3):
            with session() as db, db.begin():
                patient = db.get(Patient, patient_id, with_for_update=True)
                if patient is None:
                    return None
                data = PatientData.from_projection(patient)
                cached = db.get(PatientSummaryCache, patient_id)
                if cached is not None and cached.model == cache_model:
                    return data, cached.narrative
                rows = db.scalars(
                    select(PatientNote)
                    .where(PatientNote.patient_id == patient_id)
                    .order_by(PatientNote.timestamp, PatientNote.id)
                )
                notes = [
                    PatientNoteData(row.id, row.timestamp, row.content) for row in rows
                ]
                if not notes:
                    return data, None
                # Only publish a result for the exact notes we sent to the provider.
                if snapshot == notes:
                    db.merge(
                        PatientSummaryCache(
                            patient_id=patient_id,
                            model=cache_model,
                            narrative=narrative,
                        )
                    )
                    return data, narrative
            if attempt < 2:
                snapshot = notes
                narrative = generate(notes)
        raise SummaryNotesChanged
    except SQLAlchemyError:
        raise StorageUnavailable from None


class SummaryNotesChanged(Exception):
    pass
