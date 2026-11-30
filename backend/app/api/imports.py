from fastapi import APIRouter, Depends, HTTPException, Query

from app.database.connection import database
from app.schemas.dataset_models import ImportPreview, ImportResult
from app.services.dataset_ingestion import import_dataset, preview_dataset
from app.core.permissions import require_permission


router = APIRouter(prefix="/imports", tags=["dataset-ingestion"])


@router.get("/preview/{dataset_key}", response_model=ImportPreview, dependencies=[Depends(require_permission("settings:manage"))])
async def preview(dataset_key: str, path: str | None = Query(default=None)):
    try:
        return preview_dataset(dataset_key, path)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Dataset CSV file not found")


@router.post("/{dataset_key}", response_model=ImportResult, dependencies=[Depends(require_permission("settings:manage"))])
async def import_one(dataset_key: str, path: str | None = Query(default=None), batch_id: str | None = Query(default=None)):
    if database is None:
        raise HTTPException(status_code=503, detail="MongoDB is not configured")
    try:
        return await import_dataset(database, dataset_key, path, batch_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Dataset CSV file not found")
