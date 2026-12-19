from flask_openapi import Info, OpenAPI

from .api.health import blueprint


def create_app() -> OpenAPI:
    app = OpenAPI(__name__, info=Info(title="Patient Tracking API", version="1"))
    app.register_api(blueprint)
    return app
