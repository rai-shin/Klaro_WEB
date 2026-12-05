
import Image from "next/image";
import loadingLogo from "../../clinova brand/loading.png";

export default function LoadingScreen() {
  return (
    <main className="fixed inset-0 z-[9999] flex min-h-screen flex-col items-center justify-center bg-white">
      <div className="flex flex-col items-center">
        <Image
          src={loadingLogo}
          alt="Clinova"
          width={260}
          height={260}
          priority
          className="h-40 w-40 object-contain sm:h-48 sm:w-48"
        />

        <p className="mt-5 text-sm font-medium tracking-wide text-slate-500">
          Clinic Records & Medicine Management
        </p>
      </div>

      <div className="mt-10 flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-blue-100 border-t-blue-600" />

        <p className="text-xs font-medium tracking-wider text-slate-400">
          LOADING, PLEASE WAIT...
        </p>
      </div>
    </main>
  );
}
