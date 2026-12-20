from flask_openapi import Info, OpenAPI

from .api import health, patients
from .domain.patients import clinical_zone


def create_app() -> OpenAPI:
    clinical_zone()
    app = OpenAPI(
        __name__,
        info=Info(title="Patient Tracking API", version="1"),
        doc_prefix="/api/openapi",
        static_folder=None,
    )
    app.register_api(health.blueprint)
    app.register_api(patients.blueprint)
    return app
