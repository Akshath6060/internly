import os
from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException
from routes.skills import skills_blueprint

def create_app():
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024
    app.register_blueprint(skills_blueprint, url_prefix="/api")

    @app.get("/")
    def index():
        return jsonify({
            "success": True,
            "data": {
                "service": "Internly AI",
                "status": "healthy",
                "health": "/api/health",
            },
        })

    @app.get("/api/health")
    def health():
        return jsonify({"success": True, "data": {"service": "Internly AI", "status": "healthy"}})

    @app.errorhandler(Exception)
    def handle_error(error):
        if isinstance(error, HTTPException):
            return jsonify({
                "success": False,
                "error": {
                    "code": error.name.upper().replace(" ", "_"),
                    "message": error.description,
                },
            }), error.code
        app.logger.exception(error)
        return jsonify({"success": False, "error": {"code": "AI_SERVICE_ERROR", "message": str(error) if app.debug else "AI processing failed."}}), 500

    return app

app = create_app()

if __name__ == "__main__":
    app.run(host=os.environ.get("AI_HOST", "127.0.0.1"), port=int(os.environ.get("AI_PORT", "5000")), debug=False)
