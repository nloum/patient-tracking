from datetime import UTC, date, datetime
from typing import Annotated, Literal, Self
from uuid import UUID, uuid4

from flask import url_for
from flask_openapi import APIBlueprint
from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    ValidationInfo,
    computed_field,
    field_validator,
    model_validator,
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
    PatientNoteData,
    PatientProfileData,
    PatientSort,
    PatientSortField,
    PatientStorageUnavailable,
    PatientUpdated,
    clinical_zone,
    create_patient_note,
    delete_patient_note,
    get_patient,
    list_patient_notes,
    list_patients,
    record_patient_creation,
    record_patient_deletion,
    record_patient_update,
)
from patient_tracking.domain.summaries import (
    SummaryConfigurationMissing,
    SummaryGenerationUnavailable,
    patient_summary,
)

blueprint = APIBlueprint("patients", __name__, url_prefix="/api")
STORAGE_UNAVAILABLE_MESSAGE = (
    "Patient data is unavailable. Check DATABASE_URL, start "
    "PostgreSQL with npm run infra, and run npm run migrate."
)


class PatientPath(BaseModel):
    id: UUID


class PatientQuery(BaseModel):
    cursor: UUID | None = None
    page_size: Annotated[int, Field(ge=1, le=100)] = 25


class PatientSortCursor(BaseModel):
    id: UUID
    field: PatientSortField
    descending: bool
    value: str | None
    given_names: str | None = None

    def sort_value(self) -> str | date | None:
        if self.field == "last_visit":
            return date.fromisoformat(self.value) if self.value is not None else None
        if self.value is None:
            raise ValueError(
                "The cursor is missing a sort value. Start again on the first page."
            )
        if self.field == "name" and self.given_names is None:
            raise ValueError(
                "The name cursor is incomplete. Start again on the first page."
            )
        return self.value


class PatientSearch(PatientQuery):
    model_config = ConfigDict(extra="forbid")

    cursor: UUID | PatientSortCursor | None = None
    name: Annotated[str, StringConstraints(strip_whitespace=True)] = ""
    status: Annotated[str, StringConstraints(strip_whitespace=True)] = ""
    visit: Literal["any", "recorded", "unrecorded"] = "any"
    sort_by: PatientSortField | None = None
    descending: bool = False

    @model_validator(mode="after")
    def validate_cursor(self) -> Self:
        if self.cursor is None:
            return self
        if isinstance(self.cursor, PatientSortCursor):
            if (self.sort_by, self.descending) == (
                self.cursor.field,
                self.cursor.descending,
            ):
                self.cursor.sort_value()
                return self
        elif self.sort_by is None:
            return self
        raise ValueError(
            "The cursor does not match the current sort. Start again on the first page."
        )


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
        today = datetime.now(clinical_zone()).date()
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


class PatientSearchPage(PatientPage):
    next_cursor: UUID | PatientSortCursor | None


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


def patient_page(
    cursor: UUID | None,
    page_size: int,
    filters: PatientFilters,
    sort: PatientSort | None = None,
):
    try:
        rows, next_cursor = list_patients(cursor, page_size, filters, sort)
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    summaries = [PatientSummary.from_patient(row) for row in rows]
    if sort is not None and next_cursor is not None:
        last = summaries[-1]
        given_names = None
        if sort.field == "last_visit":
            value = last.last_visit.isoformat() if last.last_visit is not None else None
        elif sort.field == "name":
            name = rows[-1].name
            value = name.family_name
            given_names = name.given_names
        else:
            value = last.status
        cursor = PatientSortCursor(
            id=next_cursor,
            field=sort.field,
            descending=sort.descending,
            value=value,
            given_names=given_names,
        )
        return PatientSearchPage(patients=summaries, next_cursor=cursor).model_dump(
            mode="json"
        )

    return PatientPage(patients=summaries, next_cursor=next_cursor).model_dump(
        mode="json"
    )


@blueprint.get(
    "/patients",
    operation_id="listPatients",
    responses={200: PatientPage, 503: ErrorResponse},
)
def patients(query: PatientQuery):
    """List patients in UUID order. Pass next_cursor to fetch the next page."""
    return patient_page(query.cursor, query.page_size, PatientFilters())


@blueprint.post(
    "/patients/search",
    operation_id="searchPatients",
    responses={200: PatientSearchPage, 503: ErrorResponse},
)
def search_patients(body: PatientSearch):
    """Search and filter patients, with optional ordering by a visible field."""
    cursor = body.cursor
    if isinstance(cursor, PatientSortCursor):
        after = cursor.id
        after_value = cursor.sort_value()
    else:
        after = cursor
        after_value = None
    sort = (
        PatientSort(
            body.sort_by,
            body.descending,
            after_value,
            cursor.given_names if isinstance(cursor, PatientSortCursor) else None,
        )
        if body.sort_by is not None
        else None
    )
    return patient_page(
        after, body.page_size, PatientFilters(body.name, body.status, body.visit), sort
    )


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


class PatientNotePath(PatientPath):
    note_id: UUID


class PatientNoteWrite(BaseModel):
    model_config = ConfigDict(extra="forbid")

    timestamp: AwareDatetime = Field(description="Timestamp with a timezone offset.")
    content: str = Field(
        description="Note text. Enter at least one non-whitespace character."
    )

    @field_validator("content")
    @classmethod
    def require_content(cls, content: str) -> str:
        if not content.strip():
            raise ValueError("Enter some text for the note.")
        if "\x00" in content:
            raise ValueError("Remove null characters from the note text and try again.")
        return content


class PatientNoteResponse(PatientNoteWrite):
    id: UUID

    @classmethod
    def from_note(cls, note: PatientNoteData) -> Self:
        return cls(
            id=note.id, timestamp=note.timestamp.astimezone(UTC), content=note.content
        )


class PatientNotesResponse(BaseModel):
    notes: list[PatientNoteResponse]


@blueprint.post(
    "/patients/<id>/notes",
    operation_id="createPatientNote",
    responses={201: PatientNoteResponse, 404: ErrorResponse, 503: ErrorResponse},
)
def create_note(path: PatientPath, body: PatientNoteWrite):
    """Attach a note with the supplied timestamp and text to an existing patient."""
    note = PatientNoteData(uuid4(), body.timestamp, body.content)
    try:
        created = create_patient_note(path.id, note)
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    if not created:
        return patient_not_found(path.id)
    return PatientNoteResponse.from_note(note).model_dump(mode="json"), 201


@blueprint.get(
    "/patients/<id>/notes",
    operation_id="listPatientNotes",
    responses={200: PatientNotesResponse, 404: ErrorResponse, 503: ErrorResponse},
)
def list_notes(path: PatientPath):
    """List a patient's notes by timestamp, newest first, with ties ordered by ID descending."""
    try:
        notes = list_patient_notes(path.id)
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    if notes is None:
        return patient_not_found(path.id)
    return PatientNotesResponse(
        notes=[PatientNoteResponse.from_note(note) for note in notes]
    ).model_dump(mode="json")


@blueprint.delete(
    "/patients/<id>/notes/<note_id>",
    operation_id="deletePatientNote",
    responses={204: None, 404: ErrorResponse, 503: ErrorResponse},
)
def delete_note(path: PatientNotePath):
    """Delete a note belonging to the specified patient."""
    try:
        deleted = delete_patient_note(path.id, path.note_id)
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    if not deleted:
        return {
            "message": f"No note found for ID {path.note_id} on patient {path.id}. "
            f"Check the IDs or use GET /api/patients/{path.id}/notes to find a note."
        }, 404
    return "", 204


class PatientClinicalSummary(BaseModel):
    given_names: str
    family_name: str
    age: int
    blood_type: BloodType | None
    conditions: list[str]
    allergies: list[str]
    narrative: str | None


@blueprint.get(
    "/patients/<id>/summary",
    operation_id="getPatientSummary",
    responses={
        200: PatientClinicalSummary,
        404: ErrorResponse,
        502: ErrorResponse,
        503: ErrorResponse,
    },
)
def get_summary(path: PatientPath):
    """Get patient identifiers, charted clinical information, and a generated note narrative."""
    try:
        first = patient_summary(path.id)
    except SummaryConfigurationMissing:
        return {
            "message": "Summary generation needs an OpenAI API key. Set OPENAI_API_KEY "
            "in backend/.env and restart the API."
        }, 503
    except SummaryGenerationUnavailable:
        return {
            "message": "Could not generate the summary. Try again in a moment."
        }, 502
    except PatientStorageUnavailable:
        return {"message": STORAGE_UNAVAILABLE_MESSAGE}, 503

    if first is None:
        return patient_not_found(path.id)
    patient, narrative = first
    overview = PatientSummary.from_patient(patient)
    summary = PatientClinicalSummary(
        given_names=overview.given_names,
        family_name=overview.family_name,
        age=overview.age,
        blood_type=patient.profile.blood_type,
        conditions=patient.profile.conditions,
        allergies=patient.profile.allergies,
        narrative=narrative,
    )
    return summary.model_dump(mode="json"), 200, {"Cache-Control": "no-store"}
