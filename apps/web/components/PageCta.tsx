import { GithubLink } from "./GithubLink";
import { InstallCommand } from "./InstallCommand";

export async function PageCta() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-20">
      <InstallCommand />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <GithubLink />
      </div>
    </div>
  );
}
