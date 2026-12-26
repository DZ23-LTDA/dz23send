"use client";

import { Button } from "@usesend/ui/src/button";
import { DeleteResource } from "~/components/DeleteResource";
import { api } from "~/trpc/react";
import { ApiKey } from "@prisma/client";
import { toast } from "@usesend/ui/src/toaster";
import { Trash2 } from "lucide-react";
import { z } from "zod/v3";
import { completePasskeyStepUp } from "~/lib/webauthn";

export const DeleteApiKey: React.FC<{
  apiKey: Partial<ApiKey> & { id: number };
}> = ({ apiKey }) => {
  const deleteApiKeyMutation = api.apiKey.deleteApiKey.useMutation();
  const utils = api.useUtils();

  const apiKeySchema = z
    .object({
      confirmation: z
        .string()
        .min(1, "Please type the API key name to confirm"),
    })
    .refine((data) => data.confirmation === apiKey.name, {
      message: "API key name does not match",
      path: ["confirmation"],
    });

  async function onApiKeyDelete(_values: z.infer<typeof apiKeySchema>) {
    let stepUpToken: string;
    try {
      stepUpToken = await completePasskeyStepUp("api_key.revoke");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Passkey step-up required");
      return;
    }
    deleteApiKeyMutation.mutate(
      {
        id: apiKey.id,
        stepUpToken,
      },
      {
        onSuccess: () => {
          utils.apiKey.invalidate();
          toast.success(`API key deleted`);
        },
      },
    );
  }

  return (
    <DeleteResource
      title="Delete API key"
      resourceName={apiKey.name || ""}
      schema={apiKeySchema}
      isLoading={deleteApiKeyMutation.isPending}
      onConfirm={onApiKeyDelete}
      trigger={
        <Button variant="ghost" size="sm">
          <Trash2 className="h-4 w-4 text-red/80" />
        </Button>
      }
      confirmLabel="Delete API key"
    />
  );
};

export default DeleteApiKey;
