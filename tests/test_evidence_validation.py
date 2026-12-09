import ast
import json
import pathlib
import unittest


CONTRACT_PATH = pathlib.Path(__file__).parents[1] / "contracts" / "bug_report.py"
CONTRACT_SOURCE = CONTRACT_PATH.read_text(encoding="utf-8")
MODULE = ast.parse(CONTRACT_SOURCE, filename=str(CONTRACT_PATH))
VALIDATOR_NODE = next(
    node for node in MODULE.body
    if isinstance(node, ast.FunctionDef) and node.name == "_validate_evidence_url"
)
VALIDATOR_MODULE = ast.Module(body=[VALIDATOR_NODE], type_ignores=[])
exec(compile(VALIDATOR_MODULE, str(CONTRACT_PATH), "exec"), globals())


class EvidenceUrlValidationTests(unittest.TestCase):
    def setUp(self):
        self.sha = "a" * 40
        self.archive_prefix = "https://web.archive.org/web/20250101000000id_/"

    def test_accepts_matching_github_blob_and_raw_snapshots(self):
        blob = self.archive_prefix + f"https://github.com/acme/vault/blob/{self.sha}/Vault.sol"
        raw = self.archive_prefix + f"https://raw.githubusercontent.com/acme/vault/{self.sha}/Vault.sol"
        _validate_evidence_url(self.sha, blob)
        _validate_evidence_url(self.sha, raw)

    def test_rejects_lookalike_hosts(self):
        fake_archive = self.archive_prefix.replace(
            "web.archive.org", "web.archive.org.evil"
        ) + f"https://github.com/acme/vault/blob/{self.sha}/Vault.sol"
        fake_source = self.archive_prefix + (
            f"https://github.com.evil/acme/vault/blob/{self.sha}/Vault.sol"
        )
        with self.assertRaises(ValueError):
            _validate_evidence_url(self.sha, fake_archive)
        with self.assertRaises(ValueError):
            _validate_evidence_url(self.sha, fake_source)

    def test_rejects_mismatched_embedded_revision(self):
        url = self.archive_prefix + f"https://github.com/acme/vault/blob/{'b' * 40}/Vault.sol"
        with self.assertRaisesRegex(ValueError, "does not match"):
            _validate_evidence_url(self.sha, url)

    def test_pinned_demo_fixtures_match_their_embedded_revisions(self):
        demo_path = pathlib.Path(__file__).parents[1] / "deploy" / "demo_cases.json"
        demo = json.loads(demo_path.read_text(encoding="utf-8"))
        cases = demo["cases"]
        pinned = [case for case in cases if case.get("evidenceStatus") == "PINNED"]
        legacy = [case for case in cases if case.get("evidenceStatus") == "LEGACY_UNPINNED"]

        self.assertTrue(pinned)
        self.assertTrue(legacy)
        for case in pinned:
            with self.subTest(case=case["caseId"]):
                _validate_evidence_url(case["commitSha"], case["archiveUrl"])
        replay_inputs = [
            case["currentReplayEvidence"]
            for case in cases
            if case.get("currentReplayEvidence")
        ]
        for replay in replay_inputs:
            with self.subTest(replay=replay["commitSha"]):
                self.assertEqual(replay["evidenceStatus"], "PINNED")
                _validate_evidence_url(replay["commitSha"], replay["archiveUrl"])
        for case in legacy:
            self.assertTrue(case.get("evidenceNote"))


if __name__ == "__main__":
    unittest.main()
