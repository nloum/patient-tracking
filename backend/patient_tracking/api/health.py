from flask_openapi import APIBlueprint
from pydantic import BaseModel

from patient_tracking.domain.patients import clinical_zone

blueprint = APIBlueprint("health", __name__, url_prefix="/api/v1")


class HealthResponse(BaseModel):
    status: str
    clinical_timezone: str


@blueprint.get("/health", operation_id="getHealth", responses={200: HealthResponse})
def health():
    """Report that the API process is responding."""
    return {"status": "ok", "clinical_timezone": str(clinical_zone())}
