from dataclasses import dataclass
from datetime import datetime
from os import environ
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from patient_tracking.persistence import patients

PatientData = patients.PatientData
PatientNoteData = patients.PatientNoteData
BloodType = patients.BloodType
PatientFilters = patients.PatientFilters
PatientName = patients.PatientName
PatientSort = patients.PatientSort
PatientSortField = patients.PatientSortField
PatientProfileData = patients.PatientProfileData


@dataclass(frozen=True)
class PatientCreated:
    patient: PatientData


@dataclass(frozen=True)
class PatientUpdated:
    patient: PatientData


@dataclass(frozen=True)
class PatientDeleted:
    patient_id: UUID


class PatientStorageUnavailable(Exception):
    pass


class PatientCreationIntegrityError(Exception):
    pass


class InvalidPatientDate(ValueError):
    def __init__(self, field: Literal["birth_date", "last_visit"], message: str):
        self.field = field
        super().__init__(message)


def validate_patient_dates(patient: PatientData) -> None:
    today = datetime.now(clinical_zone()).date()
    if patient.birth_date > today:
        raise InvalidPatientDate("birth_date", "Date of birth cannot be in the future.")

    last_visit = patient.profile.last_visit
    if last_visit is None:
        return
    if last_visit > today:
        raise InvalidPatientDate("last_visit", "Last visit cannot be in the future.")
    if last_visit < patient.birth_date:
        raise InvalidPatientDate(
            "last_visit", "Last visit cannot be before the patient’s birth date."
        )


def get_patient(patient_id: UUID) -> PatientData | None:
    try:
        return patients.get_by_id(patient_id)
    except patients.StorageUnavailable:
        raise PatientStorageUnavailable from None


def record_patient_creation(event: PatientCreated) -> None:
    validate_patient_dates(event.patient)
    try:
        patients.record_creation(event.patient)
    except patients.PatientCreationIntegrityError:
        raise PatientCreationIntegrityError from None
    except patients.StorageUnavailable:
        raise PatientStorageUnavailable from None


def record_patient_update(event: PatientUpdated) -> bool:
    validate_patient_dates(event.patient)
    try:
        return patients.record_update(event.patient)
    except patients.StorageUnavailable:
        raise PatientStorageUnavailable from None


def record_patient_deletion(event: PatientDeleted) -> bool:
    try:
        return patients.record_deletion(event.patient_id)
    except patients.StorageUnavailable:
        raise PatientStorageUnavailable from None


def list_patients(
    after: UUID | None,
    page_size: int,
    filters: PatientFilters,
    sort: PatientSort | None = None,
) -> tuple[list[PatientData], UUID | None]:
    try:
        rows = patients.list_after(after, page_size + 1, filters, sort)
    except patients.StorageUnavailable:
        raise PatientStorageUnavailable from None

    page = rows[:page_size]
    next_cursor = page[-1].id if len(rows) > page_size else None
    return page, next_cursor


def create_patient_note(patient_id: UUID, note: PatientNoteData) -> bool:
    try:
        return patients.insert_note(patient_id, note)
    except patients.StorageUnavailable:
        raise PatientStorageUnavailable from None


def list_patient_notes(patient_id: UUID) -> list[PatientNoteData] | None:
    try:
        return patients.list_notes(patient_id)
    except patients.StorageUnavailable:
        raise PatientStorageUnavailable from None


def delete_patient_note(patient_id: UUID, note_id: UUID) -> bool:
    try:
        return patients.delete_note(patient_id, note_id)
    except patients.StorageUnavailable:
        raise PatientStorageUnavailable from None


def clinical_zone() -> ZoneInfo:
    name = environ.get("CLINICAL_TIMEZONE", "America/New_York")
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        raise RuntimeError(
            f"Invalid CLINICAL_TIMEZONE {name!r}. Set an IANA zone such as America/New_York in backend/.env and restart the API."
        ) from None
