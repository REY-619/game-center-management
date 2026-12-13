import { toNextMetadata, toNextViewport } from 'fimo-next/seo';
import { getFimoSeo } from 'fimo/seo/server';

export const generateMetadata = () => toNextMetadata(getFimoSeo({ pathname: '/' }));
export const generateViewport = () => toNextViewport(getFimoSeo({ pathname: '/' }));

export default function HomePage() {
  return (
    <div className="starter">
      <main className="starter-main">
        <div className="starter-panel">
          <img src="/fimo-logo-black.svg" alt="Fimo" className="starter-logo" />
          <div className="starter-body">
            <p>Welcome to your new Fimo site!</p>
            <ul className="starter-steps">
              <li>
                <svg
                  className="starter-icon"
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m7 11 2-2-2-2" />
                  <path d="M11 13h4" />
                  <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                </svg>
                <span>If you're working locally, you can edit it with your favorite coding agent or IDE.</span>
                <span className="starter-agents">
                  <img src="/claude-color.svg" alt="Claude" />
                  <img src="/codex.svg" alt="Codex" />
                  <img src="/copilot-color.svg" alt="Copilot" />
                  <img src="/cursor-light.svg" alt="Cursor" />
                </span>
              </li>
              <li>
                <svg
                  className="starter-icon"
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
                  <path d="M2 12h20" />
                </svg>
                <span>If you're on the web, you can edit it with the chat.</span>
              </li>
            </ul>
            <hr className="starter-rule" />
            <div className="starter-links">
              <a href="https://fimo.ai" target="_blank" rel="noreferrer">
                Fimo.ai
              </a>
              <a href="https://fimo.ai/docs" target="_blank" rel="noreferrer">
                Documentation
              </a>
              <a href="https://fimo.ai/blog" target="_blank" rel="noreferrer">
                Blog
              </a>
              <a href="https://fimo.canny.io" target="_blank" rel="noreferrer">
                Roadmap
              </a>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
