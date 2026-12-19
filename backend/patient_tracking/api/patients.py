from datetime import UTC, date, datetime
from typing import Annotated, Self
from uuid import UUID

from flask_openapi import APIBlueprint
from pydantic import BaseModel, ConfigDict, Field, computed_field

from patient_tracking.domain.patients import (
    PatientData,
    PatientStorageUnavailable,
    list_patients,
)

blueprint = APIBlueprint("patients", __name__, url_prefix="/api")
STORAGE_UNAVAILABLE_MESSAGE = (
    "Patient data is unavailable. Check DATABASE_URL, start "
    "PostgreSQL with just infra, and run just migrate."
)


class PatientQuery(BaseModel):
    cursor: UUID | None = None
    page_size: Annotated[int, Field(ge=1, le=100)] = 25


class PatientOverview(BaseModel):
    last_visit: date | None = None
    status: str = ""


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


class PatientPage(BaseModel):
    patients: list[PatientSummary]
    next_cursor: UUID | None


class ErrorResponse(BaseModel):
    message: str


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
