-- Separate operational MCP scope from read-only MCP access.
ALTER TYPE "ApiPermission" ADD VALUE IF NOT EXISTS 'MCP_WRITE';
