-- Add an explicit read-only key scope for MCP integrations.
ALTER TYPE "ApiPermission" ADD VALUE 'MCP_READ';
