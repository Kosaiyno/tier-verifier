# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
from genlayer import *

class MinimalTest(gl.Contract):
    stored_value: str
    counter: u256

    def __init__(self):
        self.stored_value = "initial"
        self.counter = u256(0)

    @gl.public.write
    def set_value(self, new_value: str) -> bool:
        self.stored_value = str(new_value).strip()
        self.counter = self.counter + u256(1)
        return True

    @gl.public.view
    def get_value(self) -> str:
        return str(self.stored_value)

    @gl.public.view
    def get_counter(self) -> u256:
        return self.counter
