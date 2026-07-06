from pydantic import BaseModel


class PullRequest(BaseModel):
    name: str


class EnableRequest(BaseModel):
    enabled: bool
