# Scanning QR codes on the shop's Wi-Fi

Customers' phones open the link inside each QR code, which comes from
`FRONTEND_URL`. With the default `http://localhost:3000`, it only opens on the
computer running FeedbackHub. To let phones on the same Wi-Fi use it:

1. Find this computer's address: `ipconfig`, then the "IPv4 Address" of the
   Wi-Fi adapter, for example `192.168.1.200`.
2. Save the settings for your Windows account (PowerShell):

   ```powershell
   [Environment]::SetEnvironmentVariable('FRONTEND_URL', 'http://192.168.1.200', 'User')
   [Environment]::SetEnvironmentVariable('FRONTEND_PORT', '80', 'User')
   [Environment]::SetEnvironmentVariable('BACKEND_PORT', '8100', 'User')
   ```

3. Allow port 80 for devices on your network (PowerShell as administrator):

   ```powershell
   New-NetFirewallRule -DisplayName 'FeedbackHub (TCP 80, private network)' -Direction Inbound -Protocol TCP -LocalPort 80 -RemoteAddress LocalSubnet -Action Allow -Profile Private
   ```

   This rule applies when Windows treats the Wi-Fi as a private network.

4. Open a new terminal in the project folder and run `docker-compose up -d`.
5. Download the QR codes again. They are generated on request, so they pick up
   the new address at once. Codes printed before the change still point to the
   old address.

## Keep the address fixed

If the computer's address changes, every printed QR code stops working. Either
reserve the address in the router (often called "DHCP reservation"), or give
the Wi-Fi adapter a static address in Windows. This installation uses a static
address, `192.168.1.200`, set in PowerShell as administrator:

```powershell
$idx = (Get-NetAdapter -Name 'Wi-Fi').ifIndex
Set-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -Dhcp Disabled
Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 | Remove-NetIPAddress -Confirm:$false
Get-NetRoute -InterfaceIndex $idx -DestinationPrefix '0.0.0.0/0' | Remove-NetRoute -Confirm:$false
New-NetIPAddress -InterfaceIndex $idx -IPAddress 192.168.1.200 -PrefixLength 24 -DefaultGateway 192.168.1.1
Set-DnsClientServerAddress -InterfaceIndex $idx -ServerAddresses 8.8.8.8, 4.2.2.2
```

Pick an address outside the router's automatic range if you can find out what
it is; otherwise Windows reports a conflict if the router ever gives the same
address to another device.

A static address applies to the adapter, not to one network. On any other
Wi-Fi this computer gets no internet until it is switched back to automatic,
as administrator:

```powershell
$idx = (Get-NetAdapter -Name 'Wi-Fi').ifIndex
Set-NetIPInterface -InterfaceIndex $idx -AddressFamily IPv4 -Dhcp Enabled
Set-DnsClientServerAddress -InterfaceIndex $idx -ResetServerAddresses
ipconfig /renew "Wi-Fi"
```

## Limits of Wi-Fi only access

- Customers must be connected to the shop's Wi-Fi, and this computer must be on.
- Google sign-in is switched off automatically: Google accepts sign-in
  redirects only over HTTPS or to localhost, never to an address like
  `http://192.168.1.200`. The button is hidden and email and password sign-in works.
- With Docker Desktop on Windows, every phone appears to come from the same
  address, so the limit of 10 reviews a minute is shared by all customers.
- Traffic is not encrypted. Owners should sign in on this computer
  (`http://localhost`) rather than over the Wi-Fi.

Reaching customers outside the Wi-Fi, or using Google sign-in, needs HTTPS: a
secure tunnel or a cloud server.
