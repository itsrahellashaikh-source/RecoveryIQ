# Supabase migration placeholder.
# This module previously provided MongoDB connection utilities.
# MongoDB is no longer used; attempting to import this module will raise
# a RuntimeError to remind you to update imports to use Supabase.

def __getattr__(name: str):
    raise RuntimeError(
        "MongoDB connection module is deprecated. Use app.database.supabase_client instead."
    )
