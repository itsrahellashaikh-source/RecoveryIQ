import asyncio
from app.database.connection import configure_mongodb, database_status

configure_mongodb()

async def main():
    try:
        status = await database_status()
    except Exception as e:
        print('MongoDB connection error:', e)
        status = 'unavailable'
    print('MongoDB status:', status)

asyncio.run(main())
