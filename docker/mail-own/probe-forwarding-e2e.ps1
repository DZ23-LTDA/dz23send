param(
  [string]$HostName = "127.0.0.1",
  [int]$Port = 11025,
  [string]$Recipient = "inbox@example.test"
)

$client = [System.Net.Sockets.TcpClient]::new($HostName, $Port)
$stream = $client.GetStream()
$reader = [System.IO.StreamReader]::new($stream)
$writer = [System.IO.StreamWriter]::new($stream)
$writer.NewLine = "`r`n"
$writer.AutoFlush = $true

function Read-SmtpResponse {
  $lines = @()
  do {
    $line = $reader.ReadLine()
    if ($null -eq $line) { throw "SMTP connection closed before a response was received" }
    $lines += $line
  } while ($line.Length -lt 4 -or $line[3] -ne " ")
  return ($lines -join " / ")
}

$responses = @()
$responses += Read-SmtpResponse
$writer.WriteLine("EHLO fixture.test")
$responses += Read-SmtpResponse
$writer.WriteLine("MAIL FROM:<sender@origin.test>")
$responses += Read-SmtpResponse
$writer.WriteLine("RCPT TO:<$Recipient>")
$responses += Read-SmtpResponse
$writer.WriteLine("DATA")
$responses += Read-SmtpResponse
$writer.Write("From: sender@origin.test`r`nTo: $Recipient`r`nSubject: DZ23 forwarding E2E`r`nMessage-ID: <dz23-forwarding-e2e@fixture.test>`r`n`r`nfixture forwarding body`r`n.`r`n")
$responses += Read-SmtpResponse
$writer.WriteLine("QUIT")
$responses += Read-SmtpResponse
$client.Dispose()

[pscustomobject]@{
  greeting = $responses[0]
  accepted = $responses[5]
  recipient = $Recipient
  quit = $responses[6]
}
