# DNS fixture de homologação local

Fixture autoritativo controlado para verificar TXT/MX pelo resolver real do
Node, sem publicar DNS externo e sem alterar o DNS do proprietário.

Imagem usada na evidência: `coredns/coredns:1.12.0@sha256:40384aa1f5ea6bfdc77997d243aec73da05f27aed0c5e9d65bfa98933c519d97`.

```powershell
$fixture = (Resolve-Path .\docs\dz23\dns-fixture).Path
docker run -d --name dz23-dns-proof `
  -p 127.0.0.1:10553:53/udp `
  -v "${fixture}\Corefile:/etc/coredns/Corefile:ro" `
  -v "${fixture}\db.example.test:/etc/coredns/db.example.test:ro" `
  coredns/coredns:1.12.0@sha256:40384aa1f5ea6bfdc77997d243aec73da05f27aed0c5e9d65bfa98933c519d97 `
  -conf /etc/coredns/Corefile

$env:DZ23_DNS_FIXTURE = "1"
pnpm --filter web exec vitest run -c vitest.unit.config.ts `
  src/server/mail/owned-dns-verification.dns-fixture.unit.test.ts

docker rm -f dz23-dns-proof
```

O teste é opt-in para não depender de Docker no CI padrão. A evidência só é
válida quando o container está identificado pelo digest e o teste termina com
`1 passed`.
