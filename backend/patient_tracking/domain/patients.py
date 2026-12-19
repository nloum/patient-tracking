from uuid import UUID

from patient_tracking.persistence import patients

PatientData = patients.PatientData
BloodType = patients.BloodType


class PatientStorageUnavailable(Exception):
    pass


def get_patient(patient_id: UUID) -> PatientData | None:
    try:
        return patients.get_by_id(patient_id)
    except patients.StorageUnavailable:
        raise PatientStorageUnavailable from None


def list_patients(
    after: UUID | None, page_size: int
) -> tuple[list[PatientData], UUID | None]:
    try:
        rows = patients.list_after(after, page_size + 1)
    except patients.StorageUnavailable:
        raise PatientStorageUnavailable from None

    page = rows[:page_size]
    next_cursor = page[-1].id if len(rows) > page_size else None
    return page, next_cursor
