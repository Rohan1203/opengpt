from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    ollama_url: str = "http://localhost:11434"
    dev_cors: bool = False
    admin_key: str = ""  # set via ADMIN_KEY env var; seeds the first admin key on startup

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
