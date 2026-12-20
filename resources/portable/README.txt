ZE Browser — portable Windows app
==================================

Start:      double-click Start.bat (or app\ZE Browser.exe).
Shortcut:   in ZE Browser, Settings > General > Create desktop shortcut puts a "ZE Browser"
            shortcut with its icon on your desktop (right-click it to pin it to the taskbar
            or Start). ZE Browser.ico next to this file is the icon for shortcuts you make
            yourself: shortcut Properties > Change Icon... > Browse... (it appears after the
            first start).
Your data:  the "data" folder next to this file (created at first start).
            It holds your accounts, groups, settings, saved passwords, logins and logs.
            Keep it when you update or move ZE Browser.
Update:     Settings > About > Check for updates > Download and restart.
            Without internet in ZE Browser: drag the new
            ZE-Browser-...-portable-win-x64.zip onto Update.bat (ZE Browser closed).
            Program files are replaced; the data folder is kept.
Why .bat:   the program files in "app" are replaced as a whole when updating. Start.bat
            lives outside that folder, so it can finish or undo an update that was
            interrupted (power loss) before it starts ZE Browser. Update.bat is only the
            manual way to update. In daily use you never need either of them.
Move:       copy the whole folder. Accounts and settings move with it; on another
            computer or Windows user, websites may ask you to sign in again and saved
            passwords must be imported from an export.
Backup:     Settings > Backup and restore exports your configuration with pictures and,
            protected by a file password, saved passwords (never cookies).

Windows may show "Windows protected your PC" because the app is not code-signed:
choose "More info" > "Run anyway".

User guide:  https://github.com/sidexhustle/ZEBrowser/wiki/ZE-Browser
Source code: https://github.com/sidexhustle/ZEBrowser (MIT licence: app\LICENSE.txt;
             bundled open-source packages: app\THIRD-PARTY-NOTICES.txt)
