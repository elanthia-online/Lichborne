# Download Lichborne

Lichborne is free. Install it once and it updates itself. Every version is on the [releases page](https://github.com/elanthia-online/Lichborne/releases).

<!-- downloads -->

## Windows

1. Download the file ending in `-setup.exe`.
2. Run it. You don't need admin rights.
3. If a blue **SmartScreen** box appears, click **More info**, then **Run anyway**. Lichborne isn't code-signed yet, so Windows doesn't recognise it.
4. Pick whether you want a desktop shortcut, then finish.

## macOS

For Apple Silicon Macs (M1 and later). There is no Intel build; ask on [Discord](https://discord.gg/ZDkXCeR72J) if you need one.

1. Download the file ending in `-mac-arm64.dmg`.
2. Open it and drag **Lichborne** into **Applications**.
3. Open **Terminal** (Applications → Utilities) and run this once:

   ```bash
   xattr -cr /Applications/Lichborne.app
   ```

4. Open Lichborne from Applications.

> [!IMPORTANT]
> Don't skip step 3. Without it macOS says *"Lichborne is damaged and can't be opened."* It isn't damaged. Apple shows that for apps that haven't been through its paid notarization, and the command clears it. You only run it once.

## Linux

For 64-bit Intel and AMD computers. All three kinds update from inside Lichborne; the deb and rpm ask for your password to install an update.

**Ubuntu, Debian and Mint:** download `Lichborne.deb`, then:

```bash
sudo apt install ./Lichborne.deb
```

**Fedora:** download `Lichborne.rpm`, then:

```bash
sudo dnf install ./Lichborne.rpm
```

**Anything else, or without installing:** download `Lichborne.AppImage`, then:

```bash
chmod +x Lichborne.AppImage
./Lichborne.AppImage
```

Keep the name `Lichborne.AppImage` so updates and shortcuts keep working. If it won't start on Ubuntu 22.04 or newer, install FUSE 2:

```bash
sudo apt install libfuse2t64   # Ubuntu 24.04
sudo apt install libfuse2      # Ubuntu 22.04
```

## Next

[Set up Lich and log in](../guide/getting-started.md#2-set-up-lich-recommended). If something goes wrong, see [Troubleshooting](../guide/troubleshooting.md).
