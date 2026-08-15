from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class LoginRequest(BaseModel):
    email: str
    password: str


@app.get("/health")
def health():
    import db
    db.test_connection()
    return "OK"


@app.post("/login")
def login(request: LoginRequest):
    return {
        "authenticated": True,
        "user": {
            "email": request.email,
        },
    }