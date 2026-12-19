from flask_openapi import APIBlueprint
from pydantic import BaseModel

blueprint = APIBlueprint("health", __name__, url_prefix="/api/v1")


class HealthResponse(BaseModel):
    status: str


@blueprint.get("/health", operation_id="getHealth", responses={200: HealthResponse})
def health():
    """Report that the API process is responding."""
    return {"status": "ok"}
