import os
import tempfile


TEST_DB_DIRECTORY = tempfile.TemporaryDirectory(prefix="campuscare-tests-")
os.environ["COMPLAINT_DB_PATH"] = os.path.join(TEST_DB_DIRECTORY.name, "test.db")
