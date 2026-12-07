param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet('store', 'exists', 'read', 'copy', 'show')]
  [string]$Action,
  [Parameter(Position = 1)]
  [string]$Email
)

$ErrorActionPreference = 'Stop'
$allowedAddresses = @(
  'asegurado.a@example.test', 'asegurado.b@example.test',
  'gestor.a@example.test', 'gestor.b@example.test', 'admin.plataforma@example.test'
)
$nativeCode = @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public static class SegurIACredentialManager {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public UInt32 Flags;
    public UInt32 Type;
    public IntPtr TargetName;
    public IntPtr Comment;
    public Int64 LastWritten;
    public UInt32 CredentialBlobSize;
    public IntPtr CredentialBlob;
    public UInt32 Persist;
    public UInt32 AttributeCount;
    public IntPtr Attributes;
    public IntPtr TargetAlias;
    public IntPtr UserName;
  }

  [DllImport("advapi32.dll", EntryPoint="CredWriteW", CharSet=CharSet.Unicode, SetLastError=true)]
  private static extern bool CredWrite(ref CREDENTIAL credential, UInt32 flags);
  [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)]
  private static extern bool CredRead(string target, UInt32 type, UInt32 flags, out IntPtr credential);
  [DllImport("advapi32.dll", EntryPoint="CredDeleteW", CharSet=CharSet.Unicode, SetLastError=true)]
  private static extern bool CredDelete(string target, UInt32 type, UInt32 flags);
  [DllImport("advapi32.dll", SetLastError=true)]
  private static extern void CredFree(IntPtr credential);

  [DllImport("user32.dll", SetLastError=true)]
  private static extern bool OpenClipboard(IntPtr owner);
  [DllImport("user32.dll", SetLastError=true)]
  private static extern bool EmptyClipboard();
  [DllImport("user32.dll", SetLastError=true)]
  private static extern bool CloseClipboard();

  public static bool Exists(string target) {
    IntPtr pointer;
    if (!CredRead(target, 1, 0, out pointer)) {
      int error = Marshal.GetLastWin32Error();
      if (error == 1168) return false;
      throw new Win32Exception(error);
    }
    CredFree(pointer);
    return true;
  }

  public static void Write(string target, string userName, string password) {
    byte[] bytes = Encoding.UTF8.GetBytes(password);
    IntPtr targetPointer = Marshal.StringToCoTaskMemUni(target);
    IntPtr userPointer = Marshal.StringToCoTaskMemUni(userName);
    IntPtr blobPointer = Marshal.AllocCoTaskMem(bytes.Length);
    try {
      Marshal.Copy(bytes, 0, blobPointer, bytes.Length);
      CREDENTIAL credential = new CREDENTIAL {
        Type = 1, TargetName = targetPointer, UserName = userPointer,
        CredentialBlob = blobPointer, CredentialBlobSize = (UInt32)bytes.Length,
        Persist = 2
      };
      if (!CredWrite(ref credential, 0)) throw new Win32Exception(Marshal.GetLastWin32Error());
    } finally {
      Array.Clear(bytes, 0, bytes.Length);
      byte[] zeroes = new byte[bytes.Length];
      Marshal.Copy(zeroes, 0, blobPointer, zeroes.Length);
      Array.Clear(zeroes, 0, zeroes.Length);
      Marshal.FreeCoTaskMem(targetPointer);
      Marshal.FreeCoTaskMem(userPointer);
      Marshal.FreeCoTaskMem(blobPointer);
    }
  }

  public static string Read(string target) {
    IntPtr pointer;
    if (!CredRead(target, 1, 0, out pointer)) throw new Win32Exception(Marshal.GetLastWin32Error());
    try {
      CREDENTIAL credential = (CREDENTIAL)Marshal.PtrToStructure(pointer, typeof(CREDENTIAL));
      byte[] bytes = new byte[credential.CredentialBlobSize];
      Marshal.Copy(credential.CredentialBlob, bytes, 0, bytes.Length);
      try { return Encoding.UTF8.GetString(bytes); }
      finally { Array.Clear(bytes, 0, bytes.Length); }
    } finally { CredFree(pointer); }
  }

  public static void Delete(string target) {
    if (!CredDelete(target, 1, 0)) {
      int error = Marshal.GetLastWin32Error();
      if (error != 1168) throw new Win32Exception(error);
    }
  }

  public static void ClearClipboard() {
    for (int attempt = 0; attempt < 20; attempt++) {
      if (OpenClipboard(IntPtr.Zero)) {
        try {
          if (!EmptyClipboard()) throw new Win32Exception(Marshal.GetLastWin32Error());
          return;
        } finally {
          CloseClipboard();
        }
      }
      System.Threading.Thread.Sleep(50);
    }
    throw new InvalidOperationException("No se pudo abrir el portapapeles para limpiarlo.");
  }
}
'@
Add-Type -TypeDefinition $nativeCode

function Get-Target([string]$Address) {
  if ($allowedAddresses -notcontains $Address) { throw 'Cuenta fuera del conjunto autorizado de fixtures.' }
  return "SegurIA.ManualFixture.$Address"
}

switch ($Action) {
  'exists' {
    $found = @($allowedAddresses | Where-Object { [SegurIACredentialManager]::Exists((Get-Target $_)) }).Count
    if ($found -eq 0) { Write-Output 'none' }
    elseif ($found -eq $allowedAddresses.Count) { Write-Output 'complete' }
    else { Write-Output 'partial' }
  }
  'store' {
    $inputData = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $properties = @($inputData.PSObject.Properties)
    if ($properties.Count -ne 5) { throw 'El conjunto de credenciales no tiene el tamaño esperado.' }
    foreach ($property in $properties) {
      $target = Get-Target $property.Name
      if ($property.Value -notmatch '^[A-Za-z0-9_-]{43,64}$') { throw 'Credencial sintética fuera del formato esperado.' }
      if ([SegurIACredentialManager]::Exists($target)) { throw 'Ya existe una credencial para este conjunto; se rechaza sobrescribirla.' }
    }
    $written = @()
    try {
      foreach ($property in $properties) {
        $target = Get-Target $property.Name
        [SegurIACredentialManager]::Write($target, $property.Name, $property.Value)
        $written += $target
      }
    } catch {
      foreach ($target in $written) { [SegurIACredentialManager]::Delete($target) }
      throw 'No se pudo guardar el conjunto completo en Windows Credential Manager.'
    }
    Write-Output 'Credenciales guardadas en Windows Credential Manager para este usuario.'
  }
  'read' {
    $result = @{}
    foreach ($address in $allowedAddresses) {
      $result[$address] = [SegurIACredentialManager]::Read((Get-Target $address))
    }
    $result | ConvertTo-Json -Compress
  }
  'copy' {
    $target = Get-Target $Email
    $password = [SegurIACredentialManager]::Read($target)
    Set-Clipboard -Value $password
    $password = $null
    Write-Host 'Contraseña copiada localmente. Péguela en el inicio de sesión y presione Enter aquí para borrar el portapapeles.'
    [void](Read-Host)
    [SegurIACredentialManager]::ClearClipboard()
    Write-Host 'Portapapeles limpiado.'
  }
  'show' {
    if ($Host.Name -ne 'ConsoleHost' -or [Console]::IsOutputRedirected) {
      throw 'La opción show requiere una consola local de Windows PowerShell sin redirección de salida.'
    }
    $target = Get-Target $Email
    $password = [SegurIACredentialManager]::Read($target)
    [Console]::Out.WriteLine($password)
    $password = $null
  }
}
