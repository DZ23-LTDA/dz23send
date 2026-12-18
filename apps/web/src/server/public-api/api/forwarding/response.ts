import type {
  ForwardingAliasResponse,
  ForwardingDestinationResponse,
} from "./schemas";

type DestinationRecord = {
  id: string;
  email: string;
  verifiedAt: Date | null;
  createdAt: Date;
};

type AliasRecord = {
  id: string;
  address: string;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
  destinations: Array<{ destination: DestinationRecord }>;
};

export function toDestinationResponse(
  destination: DestinationRecord,
): ForwardingDestinationResponse {
  return {
    id: destination.id,
    email: destination.email,
    verifiedAt: destination.verifiedAt?.toISOString() ?? null,
    createdAt: destination.createdAt.toISOString(),
  };
}

export function toAliasResponse(alias: AliasRecord): ForwardingAliasResponse {
  return {
    id: alias.id,
    address: alias.address,
    enabled: alias.enabled,
    createdAt: alias.createdAt.toISOString(),
    updatedAt: alias.updatedAt.toISOString(),
    destinations: alias.destinations.map(({ destination }) =>
      toDestinationResponse(destination),
    ),
  };
}
