import Image from "next/image";

export const FullScreenLoading = () => {
  return (
    <div className="flex items-center justify-center min-h-screen">
      <Image
        src="/dz23send-favicon.svg"
        alt="DZ23SEND"
        width={56}
        height={56}
        className="mx-auto"
      />
    </div>
  );
};
