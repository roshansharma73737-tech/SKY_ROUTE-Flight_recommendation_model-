from pathlib import Path

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]  # recommender-py/


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")

    app_env: str = "development"
    log_level: str = "INFO"
    timezone: str = "Asia/Kolkata"

    db_host: str
    db_port: int = 5432
    db_name: str = "skyroute"
    fastapi_db_user: str
    fastapi_db_password: str
    db_pool_size: int = 5
    db_max_overflow: int = 5

    internal_api_key: str

    model_dir: Path = ROOT / "ml" / "models"

    scheduler_enabled: bool = True
    price_update_minutes: int = 5
    price_update_batch: int = 400
    delay_update_minutes: int = 5

    @property
    def is_prod(self) -> bool:
        return self.app_env == "production"

    @model_validator(mode="after")
    def check_production(self):
        if self.is_prod:
            problems = []
            if len(self.internal_api_key) < 32:
                problems.append("INTERNAL_API_KEY must be at least 32 characters")
            if self.fastapi_db_password in ("fastapi_pass", "password", "changeme", ""):
                problems.append("FASTAPI_DB_PASSWORD is a default value, set a strong password")
            if problems:
                raise ValueError("Refusing to start in production: " + "; ".join(problems))
        return self


settings = Settings()