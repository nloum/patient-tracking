from datetime import UTC, date, datetime
from typing import Annotated, Self
from uuid import UUID

from flask_openapi import APIBlueprint
from pydantic import BaseModel, ConfigDict, Field, computed_field

from patient_tracking.domain.patients import (
    BloodType,
    PatientData,
    PatientStorageUnavailable,
    get_patient,
    list_patients,
)

blueprint = APIBlueprint("patients", __name__, url_prefix="/api")
STORAGE_UNAVAILABLE_MESSAGE = (
    "Patient data is unavailable. Check DATABASE_URL, start "
    "PostgreSQL with just infra, and run just migrate."
)


class PatientPath(BaseModel):
    id: UUID


class PatientQuery(BaseModel):
    cursor: UUID | None = None
    page_size: Annotated[int, Field(ge=1, le=100)] = 25


class PatientContactInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str | None = None
    phone: str | None = None


class PatientAddress(BaseModel):
    model_config = ConfigDict(extra="forbid")

    line1: str | None = None
    line2: str | None = None
    city: str | None = None
    region: str | None = None
    postal_code: str | None = None
    country: str | None = None


class PatientOverview(BaseModel):
    last_visit: date | None = None
    status: str = ""


class PatientProfile(PatientOverview):
    blood_type: BloodType | None = None
    allergies: list[str] = Field(default_factory=list)
    conditions: list[str] = Field(default_factory=list)
    contact_info: PatientContactInfo | None = None
    address: PatientAddress | None = None


class PatientSummary(PatientOverview):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)

    id: UUID
    given_names: str
    family_name: str
    birth_date: date

    @computed_field
    @property
    def age(self) -> int:
        today = datetime.now(UTC).date()
        birthday_pending = (today.month, today.day) < (
            self.birth_date.month,
            self.birth_date.day,
        )
        return today.year - self.birth_date.year - birthday_pending

    @classmethod
    def from_patient(cls, row: PatientData) -> Self:
        return cls(
            id=row.id,
            given_names=row.name.given_names,
            family_name=row.name.family_name,
            birth_date=row.birth_date,
            last_visit=row.profile.last_visit,
            status=row.profile.status,
        )


class PatientResponse(PatientProfile, PatientSummary):
    @classmethod
    def from_patient(cls, row: PatientData) -> Self:
        profile = row.profile
        contact = PatientContactInfo(
            email=profile.contact_email, phone=profile.contact_phone
        )
        address = PatientAddress(
            line1=profile.address_line1,
            line2=profile.address_line2,
            city=profile.address_city,
            region=profile.address_region,
            postal_code=profile.address_postal_code,
            country=profile.address_country,
        )
        summary = PatientSummary.from_patient(row)
        return cls(
            **summary.model_dump(exclude={"age"}),
            blood_type=profile.blood_type,
            allergies=profile.allergies,
            conditions=profile.conditions,
            contact_info=contact if contact.model_dump(exclude_none=True) else None,
            address=address if address.model_dump(exclude_none=True) else None,
        )


class PatientPage(BaseModel):
    patients: list[PatientSummary]
    next_cursor: UUID | None


class ErrorResponse(BaseModel):
    message: str


def patient_not_found(patient_id: UUID):
    return {
        "message": f"No patient found for ID {patient_id}. Check the ID or "
        "use GET /api/patients to find a patient."
    }, 404


@blueprint.get(
    "/patients",
    operation_id="listPatients",
    responses={200: PatientPage, 503: ErrorResponse},
)
def patients(query: PatientQuery):
    """List patients in UUID order. Pass next_cursor to fetch the next page."""
    try:
        rows, next_cursor = list_patients(query.cursor, query.page_size)
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    page = PatientPage(
        patients=[PatientSummary.from_patient(row) for row in rows],
        next_cursor=next_cursor,
    )
    return page.model_dump(mode="json")


@blueprint.get(
    "/patients/<id>",
    operation_id="getPatient",
    responses={200: PatientResponse, 404: ErrorResponse, 503: ErrorResponse},
)
def patient(path: PatientPath):
    """Get a patient's details by UUID."""
    try:
        row = get_patient(path.id)
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    if row is None:
        return patient_not_found(path.id)

    return PatientResponse.from_patient(row).model_dump(mode="json")
