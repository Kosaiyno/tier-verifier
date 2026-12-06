# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
from genlayer import *
import hashlib
import json

class TierDefinitions(gl.Contract):
    """
    Frozen, immutable severity tier definitions for exploit root-cause verification.

    Set once by the deployer, then frozen. SHA-256 hashes of each definition
    are stored on-chain so anyone can verify the definition has not changed.

    Tier definitions (frozen at deployment):
      Tier 1: logic bug with no fund or asset impact
      Tier 2: exploit requires special permissions or rare preconditions
      Tier 3: attacker can drain or lock funds without special permissions
      Tier 4: attacker can take over contract ownership or admin control

    These definitions are intentionally narrow and observable — no vague
    terms like "severe", "critical", or "high impact". Per the GenLayer
    Portal steward rules, vague inputs are rejected up front.
    """

    owner: Address
    tier_definitions: TreeMap[u256, str]
    tier_hashes: TreeMap[u256, str]
    is_frozen: bool

    def __init__(self):
        self.owner = gl.message.sender_address
        self.is_frozen = False

    @gl.public.write
    def set_tier_definition(self, tier: int, definition: str) -> bool:
        """Set a tier definition. Owner only. Only callable before freeze."""
        caller = str(gl.message.sender_address)
        if caller != str(self.owner):
            raise Exception("Unauthorized: Only owner can set tier definitions")
        if self.is_frozen:
            raise Exception("Tier definitions are frozen and immutable")
        if tier < 1 or tier > 4:
            raise ValueError("Tier must be between 1 and 4")
        clean_def = str(definition).strip()
        if len(clean_def) < 10:
            raise ValueError("Tier definition too short — must be specific and observable")
        # Reject vague / unobservable terms
        vague = ["severe", "critical", "high impact", "good progress", "innovative"]
        for term in vague:
            if term in clean_def.lower():
                raise ValueError(f"Tier definition contains vague term: '{term}'")
        d_key = u256(tier)
        self.tier_definitions[d_key] = clean_def
        self.tier_hashes[d_key] = hashlib.sha256(clean_def.encode("utf-8")).hexdigest()
        return True

    @gl.public.write
    def freeze_definitions(self) -> bool:
        """Lock all tier definitions. Owner only. Irreversible."""
        caller = str(gl.message.sender_address)
        if caller != str(self.owner):
            raise Exception("Unauthorized: Only owner can freeze tier definitions")
        self.is_frozen = True
        return True

    @gl.public.view
    def get_tier_definition(self, tier: int) -> str:
        d_key = u256(tier)
        if d_key in self.tier_definitions:
            return str(self.tier_definitions[d_key])
        return "Tier definition not found"

    @gl.public.view
    def get_tier_hash(self, tier: int) -> str:
        d_key = u256(tier)
        if d_key in self.tier_hashes:
            return str(self.tier_hashes[d_key])
        return ""

    @gl.public.view
    def is_definitions_frozen(self) -> bool:
        return self.is_frozen
