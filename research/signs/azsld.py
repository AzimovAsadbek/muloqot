"""Read selected members of the authors' public AzSLD sentence archive (CC BY 4.0)."""

import argparse
import io
import time
import zipfile
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

from dataset import write_once

URL = "https://zenodo.org/records/14222948/files/AzSLD_Sentences.zip"
SIZE = 43_833_621_507


class Archive(io.RawIOBase):
    """Seekable HTTP ranges. Bound downloads and check the offset even behind a cache."""

    def __init__(self):
        self.pos = 0
        self.start = 0
        self.block = b""

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=0):
        self.pos = (0, self.pos, SIZE)[whence] + offset
        if self.pos < 0:
            raise OSError("Negative archive offset")
        return self.pos

    def read(self, n=-1):
        n = SIZE - self.pos if n < 0 else min(n, SIZE - self.pos)
        if n <= 0:
            return b""
        if n > 64 * 1024**2:
            raise ValueError("Select a smaller archive member")
        if not self.start <= self.pos < self.pos + n <= self.start + len(self.block):
            start = self.pos
            end = min(SIZE, start + max(n, 65_536)) - 1
            self.block = self.fetch(start, end)
            self.start = start
        i = self.pos - self.start
        self.pos += n
        return self.block[i : i + n]

    @staticmethod
    def fetch(start, end):
        chunks = []
        offset = start
        failures = 0
        while offset <= end:
            stop = min(end, offset + 524287)
            req = Request(
                URL + f"?download=1&range={offset}-{stop}",
                headers={
                    "Range": f"bytes={offset}-{stop}",
                    "Accept-Encoding": "identity",
                },
            )
            try:
                with urlopen(req, timeout=45) as res:
                    if (
                        res.status != 206
                        or res.headers.get("Content-Range")
                        != f"bytes {offset}-{stop}/{SIZE}"
                    ):
                        raise OSError("Unexpected archive range")
                    data = res.read(stop - offset + 2)
                    if not 0 < len(data) <= stop - offset + 1:
                        raise OSError("Invalid archive response length")
                chunks.append(data)
                offset += len(data)
                failures = 0
            except (OSError, URLError) as exc:
                failures += 1
                if failures == 4:
                    raise OSError("Could not read archive range") from exc
                time.sleep(failures)
        return b"".join(chunks)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--list", action="store_true", help="List public archive paths and sizes"
    )
    parser.add_argument("--member", help="Exact path from the versioned archive")
    parser.add_argument(
        "--output", type=Path, help="New private local file for that member"
    )
    args = parser.parse_args()
    if not args.list and not (args.member and args.output):
        parser.error("Use --list or --member NAME --output PATH")
    with zipfile.ZipFile(Archive()) as archive:
        if args.list:
            for item in archive.infolist():
                print(item.file_size, item.filename, sep="\t")
        else:
            entry = archive.getinfo(args.member)
            if entry.is_dir() or not 0 < entry.file_size <= 64 * 1024**2:
                raise ValueError("Expected a bounded regular file")
            data = archive.read(entry)  # Verifies the member's published ZIP CRC.
            write_once(args.output, data)


if __name__ == "__main__":
    main()
