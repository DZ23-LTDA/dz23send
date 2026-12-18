import { Button } from "@usesend/ui/src/button";
import { CodeBlock } from "@usesend/ui/src/code-block";
import { CodeBlockWithCopy } from "@usesend/ui/src/code-block-with-copy";
import { CodeExampleClient } from "./CodeExampleClient";

const TS_CODE = `const response = await fetch("https://api.example.com/v1/emails", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: "Bearer dz23_example_key",
  },
  body: JSON.stringify({
  to: "hello@acme.com",
  from: "hello@company.com",
  subject: "DZ23 Send email",
  html: "<p>Mensagem enviada pelo DZ23 Send</p>",
  text: "Mensagem enviada pelo DZ23 Send",
  }),
});`;

const PY_CODE = `import requests

response = requests.post("https://api.example.com/v1/emails", headers={
    "Authorization": "Bearer dz23_example_key",
}, json={
    "to": "hello@acme.com",
    "from": "hello@company.com",
    "subject": "DZ23 Send email",
    "html": "<p>Mensagem enviada pelo DZ23 Send</p>",
    "text": "Mensagem enviada pelo DZ23 Send",
})

print(response.json())`;

const GO_CODE = `package main

import (
    "fmt"
    "io"
    "net/http"
    "strings"
)

func main() {
    url := "https://api.example.com/v1/emails"

    payload := strings.NewReader("{\n     \\"to\\": \\"hello@acme.com\\",\n     \\"from\\": \\"hello@company.com\\",\n     \\"subject\\": \\"DZ23 email\\",\n     \\"html\\": \\"<p>DZ23 delivers reliable product email</p>\\",\n     \\"text\\": \\"DZ23 delivers reliable product email\\"\n    }")

    req, _ := http.NewRequest("POST", url, payload)
    req.Header.Add("Content-Type", "application/json")
    req.Header.Add("Authorization", "Bearer dz23_example_key")

    res, _ := http.DefaultClient.Do(req)
    defer res.Body.Close()

    body, _ := io.ReadAll(res.Body)
    fmt.Println(res)
    fmt.Println(string(body))
}`;

const PHP_CODE = `<?php

$ch = curl_init('https://api.example.com/v1/emails');
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => [
    'Content-Type: application/json',
    'Authorization: Bearer dz23_example_key',
  ],
  CURLOPT_POST => true,
  CURLOPT_POSTFIELDS => json_encode([
    'to' => 'hello@acme.com',
    'from' => 'hello@company.com',
    'subject' => 'DZ23 Send email',
    'html' => '<p>Mensagem enviada pelo DZ23 Send</p>',
    'text' => 'Mensagem enviada pelo DZ23 Send',
  ]),
]);

$response = curl_exec($ch);
if ($response === false) {
  echo 'cURL error: ' . curl_error($ch);
} else {
  echo $response;
}
curl_close($ch);`;

export function CodeExample() {
  const languages = [
    {
      key: "ts",
      label: "TypeScript",
      shiki: "typescript" as const,
      code: TS_CODE,
    },
    {
      key: "py",
      label: "Python",
      shiki: "python" as const,
      code: PY_CODE,
    },
    {
      key: "go",
      label: "Go",
      shiki: "go" as const,
      code: GO_CODE,
    },
    {
      key: "php",
      label: "PHP",
      shiki: "php" as const,
      code: PHP_CODE,
    },
  ];

  return (
    <section className="py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-6">
        <div className="text-center">
          <div className="mb-2 text-sm uppercase tracking-wider text-primary">
            Para desenvolvedores
          </div>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground max-w-2xl mx-auto">
            APIs simples e exemplos práticos para integrar o envio ao seu
            produto sem depender de um relay de terceiros.
          </p>
        </div>

        <div className="mt-8 overflow-hidden">
          <CodeExampleClient
            languages={languages.map(({ key, label, code, shiki }) => ({
              key,
              label,
              panel: (
                <CodeBlockWithCopy code={code}>
                  <CodeBlock
                    lang={shiki}
                    className="overflow-x-auto p-4 rounded-[10px]"
                  >
                    {code}
                  </CodeBlock>
                </CodeBlockWithCopy>
              ),
            }))}
          />
        </div>

        <div className="mt-6 flex items-center justify-center gap-3">
          <Button size="lg" className="px-6" asChild>
            <a
              href={process.env.NEXT_PUBLIC_DOCS_URL ?? "/docs"}
              target="_blank"
              rel="noopener noreferrer"
            >
              Ler a documentação
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
}

export default CodeExample;
