import Image from "next/image";
import Link from "next/link";
// Replaced StatusBadge with external status badge image

const REPO = "DZ23-LTDA/dz23send";
const REPO_URL = `https://github.com/${REPO}`;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
const DOCS_URL = process.env.NEXT_PUBLIC_DOCS_URL ?? "/docs";

export function SiteFooter() {
  return (
    <footer className="py-10 border-t border-border">
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col sm:flex-row sm:items-start gap-4">
          <div className="flex items-center gap-2 sm:w-56">
            <Image
              src="/dz23send-favicon.svg"
              alt="DZ23SEND"
              width={24}
              height={24}
            />
            <span className="text-primary font-mono">DZ23</span>
          </div>

          <div className="sm:ml-auto flex items-start gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-12 gap-y-2 text-sm">
              <div>
                <div className="text-xs uppercase tracking-wider mb-2">
                  Product
                </div>
                <ul className="space-y-2 text-muted-foreground">
                  <li>
                    <a
                      href={APP_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-foreground text-xs"
                    >
                      Dashboard
                    </a>
                  </li>
                  <li>
                    <a
                      href={REPO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-foreground text-xs"
                    >
                      GitHub
                    </a>
                  </li>
                  <li>
                    <a
                      href={DOCS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-foreground text-xs"
                    >
                      Docs
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <div className="text-xs uppercase tracking-wider  mb-2">
                  Contact
                </div>
                <ul className="space-y-2 text-muted-foreground">
                  <li>
                    <a
                      href={REPO_URL + "/issues"}
                      className="hover:text-foreground text-xs"
                    >
                      Support
                    </a>
                  </li>
                  <li>
                    <a
                      href={REPO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-foreground text-xs"
                    >
                      GitHub
                    </a>
                  </li>
                  <li>
                    <a
                      href={REPO_URL + "/discussions"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-foreground text-xs"
                    >
                      Discussions
                    </a>
                  </li>
                  <li>
                    <a
                      href={REPO_URL + "/issues"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-foreground text-xs"
                    >
                      Issues
                    </a>
                  </li>
                  <li>
                    <a
                      href={REPO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-foreground text-xs"
                    >
                      Community
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <div className="text-xs uppercase tracking-wider mb-2">
                  Company
                </div>
                <ul className="space-y-2 text-muted-foreground">
                  <li>
                    <Link
                      href="/privacy"
                      className="hover:text-foreground text-xs"
                    >
                      Privacy
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/terms"
                      className="hover:text-foreground text-xs"
                    >
                      Terms
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/legal/source"
                      className="hover:text-foreground text-xs"
                    >
                      Source
                    </Link>
                  </li>
                </ul>
              </div>
            </div>

            <a
              href={REPO_URL + "/issues"}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Service status"
              title="Service status"
              className="inline-flex items-center"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/dz23send-favicon.svg"
                alt="DZ23SEND"
                className="h-5 w-5"
              />
            </a>
          </div>
        </div>

        <div className="mt-6 text-xs text-muted-foreground mx-auto text-center">
          © {new Date().getFullYear()} DZ23. Todos os direitos reservados.
        </div>
      </div>
    </footer>
  );
}
