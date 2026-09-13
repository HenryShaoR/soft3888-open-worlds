class AIError(Exception):
    """Provider-independent failure that can be returned safely to the client."""
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
