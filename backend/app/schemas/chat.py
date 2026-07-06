from pydantic import BaseModel


class ModelOptions(BaseModel):
    temperature: float = 0.7
    top_p: float = 0.9
    top_k: int = 40
    repeat_penalty: float = 1.1


class ChatRequest(BaseModel):
    model: str
    message: str
    history: list[dict] = []
    system_prompt: str = ""
    options: ModelOptions = ModelOptions()
