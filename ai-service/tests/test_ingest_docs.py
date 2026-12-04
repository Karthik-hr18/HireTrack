from pathlib import Path
from types import SimpleNamespace

import pytest

from scripts import ingest_docs


def test_resolve_mongo_config_uses_backend_mongo_uri(monkeypatch) -> None:
    monkeypatch.delenv("MONGODB_URI", raising=False)
    monkeypatch.setenv("MONGO_URI", "mongodb://backend.example.test")
    monkeypatch.delenv("MONGODB_DB_NAME", raising=False)

    assert ingest_docs.resolve_mongo_config() == (
        "mongodb://backend.example.test",
        "hiretrack",
    )


def test_resolve_mongo_config_rejects_missing_uri(monkeypatch) -> None:
    monkeypatch.delenv("MONGODB_URI", raising=False)
    monkeypatch.delenv("MONGO_URI", raising=False)

    with pytest.raises(RuntimeError, match="Set MONGODB_URI or MONGO_URI"):
        ingest_docs.resolve_mongo_config()


def test_ingestion_uses_versioned_collection_without_removing_old_collection(
    monkeypatch,
    tmp_path: Path,
) -> None:
    (tmp_path / "Hiring_FAQ.pdf").write_bytes(b"test pdf")

    class FakeTargetCollection:
        def __init__(self) -> None:
            self.deleted_queries: list[dict] = []
            self.bulk_operation_batches = []

        def create_index(self, *args, **kwargs) -> None:
            self.index_args = args
            self.index_kwargs = kwargs

        def bulk_write(self, operations, ordered: bool):
            self.bulk_operation_batches.append(operations)
            assert ordered is False
            return SimpleNamespace(upserted_count=len(operations), modified_count=0)

        def delete_many(self, query: dict) -> None:
            self.deleted_queries.append(query)

        def count_documents(self, query: dict) -> int:
            return sum(len(batch) for batch in self.bulk_operation_batches)

    class FakeDatabase:
        def __init__(self, target_collection: FakeTargetCollection) -> None:
            self.target_collection = target_collection
            self.source_collection = FakeSourceCollection()
            self.requested_collections = []

        def __getitem__(self, name: str):
            self.requested_collections.append(name)
            if name == "knowledgechunks":
                return self.source_collection
            return self.target_collection

    class FakeMongoClient:
        def __init__(self, *_args, **_kwargs) -> None:
            self.database = FakeDatabase(target_collection)
            self.closed = False

        def __getitem__(self, name: str) -> FakeDatabase:
            assert name == "hiretrack"
            return self.database

        def close(self) -> None:
            self.closed = True

    class FakeSourceCollection:
        def __init__(self) -> None:
            self.queries = []
            self.documents = [
                {
                    "_id": "existing-id",
                    "documentId": "legacy-guide",
                    "audience": "candidate",
                    "sourceTitle": "Legacy Guide",
                    "pageNumber": 1,
                    "chunkIndex": 0,
                    "text": "Previously stored hiring content.",
                    "embedding": [0.0, 0.0],
                }
            ]

        def find(self, query: dict):
            self.queries.append(query)
            return self.documents

    target_collection = FakeTargetCollection()
    mongo_client = FakeMongoClient("mongodb://example.test")
    monkeypatch.setattr(ingest_docs, "SAMPLE_DOCS_DIR", tmp_path)
    monkeypatch.setattr(ingest_docs, "MongoClient", lambda *args, **kwargs: mongo_client)
    monkeypatch.setattr(
        ingest_docs,
        "PdfReader",
        lambda _path: SimpleNamespace(
            pages=[SimpleNamespace(extract_text=lambda: "Candidate hiring information.")]
        ),
    )
    monkeypatch.setattr(
        ingest_docs,
        "embed_texts_batch",
        lambda texts: [[0.1] * 384 for _ in texts],
    )

    ingest_docs.ingest_pdfs("mongodb://example.test", "hiretrack")

    assert ingest_docs.EMBEDDING_COLLECTION in mongo_client.database.requested_collections
    assert mongo_client.database.requested_collections.count("knowledgechunks") == 1
    assert len(target_collection.bulk_operation_batches) == 2
    assert mongo_client.database.source_collection.queries == [{"audience": "candidate"}]
    assert target_collection.deleted_queries
    assert all("documentId" in query for query in target_collection.deleted_queries)
    assert mongo_client.closed
