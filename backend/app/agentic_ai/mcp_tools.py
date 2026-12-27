
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from langchain_mcp_adapters.client import MultiServerMCPClient

load_dotenv()
BASE_DIR = Path(__file__).resolve().parents[2]

PUBMED_SERVER_PATH = (
    BASE_DIR / "mcp_servers" / "mcp-pubmed" / "main.py"
)

MEDICAL_SERVER_PATH = (
    BASE_DIR / "app" / "mcp_servers" / "medical_mcp_server.py"
)


client = MultiServerMCPClient({
    "pubmed": {
        "transport": "stdio",
        "command": sys.executable,
        "args": [str(PUBMED_SERVER_PATH)],
        "env": {
            "NCBI_API_KEY": os.getenv("NCBI_API_KEY", ""),
        }
    },
    "medical": {
        "transport": "stdio",
        "command": sys.executable,
        "args": [str(MEDICAL_SERVER_PATH)]
    }
})
async def initialize_mcp():

    if not PUBMED_SERVER_PATH.exists():
        raise FileNotFoundError(
            f"PubMed MCP server not found: {PUBMED_SERVER_PATH}"
        )
    
    if not MEDICAL_SERVER_PATH.exists():
        raise FileNotFoundError(
            f"Medical MCP server not found: {MEDICAL_SERVER_PATH}"
        )

    tools = await client.get_tools()

    print("PubMed MCP initialized successfully.")

    for tool in tools:
        print(f"Available tool: {tool.name}")

    return tools

async def get_mcp_tool(tool_name):

    tools = await client.get_tools()

    for tool in tools:
        if tool.name == tool_name or tool.name.endswith(f"_{tool_name}"):
            return tool

    raise ValueError(f"MCP tool '{tool_name}' not found.")


async def call_mcp_tool(tool_name, arguments):

    try:
        tool = await get_mcp_tool(tool_name)

        result = await tool.ainvoke(arguments)

        return str(result)

    except Exception as e:
        return f"PubMed MCP Error: {str(e)}"


async def search_pubmed(query):

    return await call_mcp_tool(
        "search_pubmed",
        {
            "query": query,
            "max_results": 5,
            "sort": "date"
        }
    )

async def get_article(pmid):

    return await call_mcp_tool(
        "get_article",
        {
            "pmid": str(pmid)
        }
    )
async def get_full_text(pmid):

    return await call_mcp_tool(
        "get_full_text",
        {
            "pmid": str(pmid)
        }
    )

async def get_related_articles(pmid):

    return await call_mcp_tool(
        "get_related_articles",
        {
            "pmid": str(pmid),
            "max_results": 5
        }
    )

async def search_by_author(author):

    return await call_mcp_tool(
        "search_by_author",
        {
            "author": author,
            "max_results": 5
        }
    )

async def find_nearby_hospitals(place_name, radius_m=5000):

    return await call_mcp_tool(
        "find_nearby_hospitals",
        {
            "place_name": place_name,
            "radius_m": radius_m
        }
    )

async def find_nearby_doctors(
    place_name,
    radius_m=5000,
    specialty=""
):

    return await call_mcp_tool(
        "find_nearby_doctors",
        {
            "place_name": place_name,
            "radius_m": radius_m,
            "specialty": specialty
        }
    )