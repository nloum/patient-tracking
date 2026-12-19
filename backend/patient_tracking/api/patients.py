from datetime import UTC, date, datetime
from typing import Annotated, Literal, Self
from uuid import UUID, uuid4

from flask import url_for
from flask_openapi import APIBlueprint
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationInfo,
    computed_field,
    field_validator,
)

from patient_tracking.domain.patients import (
    BloodType,
    InvalidPatientDate,
    PatientCreated,
    PatientCreationIntegrityError,
    PatientData,
    PatientDeleted,
    PatientFilters,
    PatientName,
    PatientProfileData,
    PatientStorageUnavailable,
    PatientUpdated,
    get_patient,
    list_patients,
    record_patient_creation,
    record_patient_deletion,
    record_patient_update,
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


class PatientSearch(PatientQuery):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str, StringConstraints(strip_whitespace=True)] = ""
    status: Annotated[str, StringConstraints(strip_whitespace=True)] = ""
    visit: Literal["any", "recorded", "unrecorded"] = "any"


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


class PatientWrite(PatientProfile):
    model_config = ConfigDict(extra="forbid")

    given_names: Annotated[str, StringConstraints(strip_whitespace=True)] = ""
    family_name: Annotated[str, StringConstraints(strip_whitespace=True)] = Field(
        default="", validate_default=True
    )
    birth_date: date

    @field_validator("family_name")
    @classmethod
    def require_a_name(cls, value: str, info: ValidationInfo) -> str:
        if not value and not info.data.get("given_names"):
            raise ValueError("Enter given names or a family name.")
        return value

    def for_patient(self, patient_id: UUID) -> PatientData:
        contact = self.contact_info or PatientContactInfo()
        address = self.address or PatientAddress()
        return PatientData(
            id=patient_id,
            name=PatientName(self.given_names, self.family_name),
            birth_date=self.birth_date,
            profile=PatientProfileData(
                last_visit=self.last_visit,
                status=self.status,
                blood_type=self.blood_type,
                allergies=self.allergies,
                conditions=self.conditions,
                contact_email=contact.email,
                contact_phone=contact.phone,
                address_line1=address.line1,
                address_line2=address.line2,
                address_city=address.city,
                address_region=address.region,
                address_postal_code=address.postal_code,
                address_country=address.country,
            ),
        )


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


@blueprint.errorhandler(InvalidPatientDate)
def invalid_patient_date(error: InvalidPatientDate):
    return [
        {
            "type": "value_error",
            "loc": [error.field],
            "msg": str(error),
            "input": None,
        }
    ], 422


def patient_not_found(patient_id: UUID):
    return {
        "message": f"No patient found for ID {patient_id}. Check the ID or "
        "use GET /api/patients to find a patient."
    }, 404


def patient_page(query: PatientQuery, filters: PatientFilters):
    try:
        rows, next_cursor = list_patients(query.cursor, query.page_size, filters)
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    page = PatientPage(
        patients=[PatientSummary.from_patient(row) for row in rows],
        next_cursor=next_cursor,
    )
    return page.model_dump(mode="json")


@blueprint.get(
    "/patients",
    operation_id="listPatients",
    responses={200: PatientPage, 503: ErrorResponse},
)
def patients(query: PatientQuery):
    """List patients in UUID order. Pass next_cursor to fetch the next page."""
    return patient_page(query, PatientFilters())


@blueprint.post(
    "/patients/search",
    operation_id="searchPatients",
    responses={200: PatientPage, 503: ErrorResponse},
)
def search_patients(body: PatientSearch):
    """Search names by substring and filter by status or visit presence."""
    return patient_page(body, PatientFilters(body.name, body.status, body.visit))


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


@blueprint.post(
    "/patients",
    operation_id="createPatient",
    responses={201: PatientResponse, 500: ErrorResponse, 503: ErrorResponse},
)
def create_patient(body: PatientWrite):
    """Create a patient and assign a UUID."""
    row = body.for_patient(uuid4())
    try:
        record_patient_creation(PatientCreated(row))
    except PatientCreationIntegrityError:
        return {
            "message": "Could not create the patient. Retry the request. If the "
            "problem persists, contact support."
        }, 500
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    created = PatientResponse.from_patient(row)
    return (
        created.model_dump(mode="json"),
        201,
        {"Location": url_for("patients.patient", id=created.id)},
    )


@blueprint.put(
    "/patients/<id>",
    operation_id="updatePatient",
    responses={200: PatientResponse, 404: ErrorResponse, 503: ErrorResponse},
)
def update_patient(path: PatientPath, body: PatientWrite):
    """Replace a patient's details."""
    row = body.for_patient(path.id)
    try:
        updated = record_patient_update(PatientUpdated(row))
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    if not updated:
        return patient_not_found(path.id)
    return PatientResponse.from_patient(row).model_dump(mode="json")


@blueprint.delete(
    "/patients/<id>",
    operation_id="deletePatient",
    responses={204: None, 404: ErrorResponse, 503: ErrorResponse},
)
def delete_patient(path: PatientPath):
    """Delete an existing patient."""
    try:
        deleted = record_patient_deletion(PatientDeleted(path.id))
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    if not deleted:
        return patient_not_found(path.id)
    return "", 204
