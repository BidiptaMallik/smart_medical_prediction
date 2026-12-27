
from mcp.server.fastmcp import FastMCP
import httpx
import re
import asyncio
from urllib.parse import quote

mcp = FastMCP("Medical MCP Server")

OVERPASS_URL = "https://overpass-api.de/api/interpreter"

async def get_coordinates(place_name: str):

    url = "https://nominatim.openstreetmap.org/search"

    headers = {
        "User-Agent": "SmartHealthcareSystem/1.0 (contact: bidiptamallik0@gmail.com)"
    }

    params = {
        "q": place_name,
        "format": "json",
        "limit": 1
    }

    async with httpx.AsyncClient(timeout=30) as client:

        response = await client.get(
            url,
            params=params,
            headers=headers
        )

        response.raise_for_status()

        results = response.json()

        if not results:
            raise ValueError(
                f"Location not found: {place_name}"
            )

        return (
            float(results[0]["lat"]),
            float(results[0]["lon"])
        )

async def search_overpass(query: str):
    headers = {
        "User-Agent": "SmartHealthcareSystem/1.0 (contact: bidiptamallik0@gmail.com)",
        "Accept": "application/json"
    }

    wait_time = 30

    async with httpx.AsyncClient(timeout=120) as client:

        for attempt in range(3):

            try:
                response = await client.post(
                    OVERPASS_URL,
                    data={"data": query},
                    headers=headers
                )

                response.raise_for_status()

                if "json" not in response.headers.get(
                    "content-type", ""
                ).lower():
                    raise RuntimeError(
                        "Overpass returned a non-JSON response"
                    )

                data = response.json()

                places = []

                for element in data.get("elements", []):
                    tags = element.get("tags", {})
                    center = element.get("center", {})

                    places.append({
                        "name": tags.get("name", "Name unavailable"),
                        "latitude": element.get("lat", center.get("lat")),
                        "longitude": element.get("lon", center.get("lon")),
                        "address": tags.get("addr:full", ""),
                        "city": tags.get("addr:city", ""),
                        "phone": tags.get(
                            "phone", tags.get("contact:phone", "")
                        ),
                        "website": tags.get(
                            "website", tags.get("contact:website", "")
                        ),
                        "type": tags.get(
                            "amenity", tags.get("healthcare", "")
                        ),
                        "specialty": tags.get(
                            "healthcare:speciality",
                            tags.get(
                                "healthcare:specialty",
                                tags.get("speciality", "")
                            )
                        )
                    })

                return places

            except httpx.HTTPStatusError as error:

                if (
                    error.response.status_code
                    not in [429, 502, 503, 504]
                    or attempt == 2
                ):
                    raise

                print(
                    f"Overpass busy. Retrying in {wait_time} seconds..."
                )

                await asyncio.sleep(wait_time)
                wait_time *= 2

    return []


def validate_location(latitude, longitude, radius_m):
    if not -90 <= latitude <= 90:
        raise ValueError("Invalid latitude")

    if not -180 <= longitude <= 180:
        raise ValueError("Invalid longitude")

    if not 100 <= radius_m <= 50000:
        raise ValueError("Radius must be between 100 and 50000 metres")


@mcp.tool()
async def find_nearby_hospitals(
    place_name: str,
    radius_m: int = 5000
):
    """Find hospitals near a named location."""

    latitude, longitude = await get_coordinates(place_name)

    validate_location(latitude, longitude, radius_m)
    query = f"""
    [out:json][timeout:40];
    (
      nwr(around:{radius_m},{latitude},{longitude})
        ["amenity"="hospital"];

      nwr(around:{radius_m},{latitude},{longitude})
        ["healthcare"="hospital"];
    );
    out center tags;
    """

    results = await search_overpass(query)

    return {
        "total": len(results),
        "hospitals": results
    }


@mcp.tool()
async def find_nearby_doctors(
    place_name: str,
    radius_m: int = 5000,
    specialty: str = ""
):
    """Find doctors and clinics near a named location."""

    latitude, longitude = await get_coordinates(place_name)

    validate_location(latitude, longitude, radius_m)

    query = f"""
    [out:json][timeout:40];
    (
      nwr(around:{radius_m},{latitude},{longitude})
        ["amenity"="doctors"];

      nwr(around:{radius_m},{latitude},{longitude})
        ["amenity"="clinic"];

      nwr(around:{radius_m},{latitude},{longitude})
        ["healthcare"="doctor"];

      nwr(around:{radius_m},{latitude},{longitude})
        ["healthcare"="clinic"];
    );
    out center tags;
    """

    results = await search_overpass(query)

    if specialty.strip():
        term = re.escape(specialty.strip().lower())

        results = [
            place for place in results
            if re.search(
                term,
                (
                    place["specialty"] + " " + place["name"]
                ).lower()
            )
        ]

    return {
        "total": len(results),
        "doctors_and_clinics": results
    }


if __name__ == "__main__":
    mcp.run(transport="stdio")
