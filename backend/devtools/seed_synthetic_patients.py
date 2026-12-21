from datetime import date
from uuid import NAMESPACE_URL, uuid5

from faker import Faker
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError

from patient_tracking.persistence.patients import (
    Patient,
    PatientCreatedRecord,
    StorageUnavailable,
    session,
)

PATIENT_COUNT = 100


def main() -> None:
    fake = Faker("en_US")
    fake.seed_instance(1)
    events = [
        {
            "patient_id": uuid5(
                NAMESPACE_URL, f"patient-tracking/demo/patient/{index}"
            ),
            "given_names": fake.first_name(),
            "family_name": fake.last_name(),
            "birth_date": fake.date_between_dates(date(1930, 1, 1), date(2025, 12, 31)),
        }
        for index in range(PATIENT_COUNT)
    ]

    try:
        with session() as db, db.begin():
            new_events = db.scalars(
                insert(PatientCreatedRecord)
                .on_conflict_do_nothing(index_elements=["patient_id"])
                .returning(PatientCreatedRecord),
                events,
            )
            projections = [
                Patient(
                    id=event.patient_id, name=event.name, birth_date=event.birth_date
                )
                for event in new_events
            ]
            db.add_all(projections)
    except (StorageUnavailable, SQLAlchemyError):
        raise SystemExit(
            "Could not seed synthetic patients. Check backend/.env, start PostgreSQL "
            "with npm run infra, then run npm run migrate and retry."
        ) from None
    print(f"Added {len(projections)} synthetic patients.")


if __name__ == "__main__":
    main()
