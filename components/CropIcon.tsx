export default function CropIcon({ crop }: { crop: string }) {
  const kind = crop.toLowerCase();

  if (kind === "rice") {
    return (
      <svg className="crop-icon" viewBox="0 0 64 64" role="img" aria-label="Rice crop illustration">
        <path d="M32 55V20M32 34 19 24M32 40l14-13M32 48 18 42" />
        <path d="M18 24c-7-1-8-7-8-7 7-1 11 2 11 7M46 27c7-1 8-7 8-7-7-1-11 2-11 7M18 42c-7-1-8-7-8-7 7-1 11 2 11 7" />
        <path d="M14 57h36" className="crop-icon__ground" />
      </svg>
    );
  }

  if (kind === "maize" || kind === "corn") {
    return (
      <svg className="crop-icon" viewBox="0 0 64 64" role="img" aria-label="Maize crop illustration">
        <path d="M32 57V15M32 32 17 24M32 40l16-9M32 49 17 42" />
        <path d="M26 16c0-6 6-10 6-10s6 4 6 10M29 17h6M29 22h6M29 27h6M29 32h6" className="crop-icon__grain" />
        <path d="M14 58h36" className="crop-icon__ground" />
      </svg>
    );
  }

  if (kind === "cotton") {
    return (
      <svg className="crop-icon" viewBox="0 0 64 64" role="img" aria-label="Cotton crop illustration">
        <path d="M32 56V23M32 38 18 29M32 44l14-11" />
        <path d="M15 27c-4-7 4-12 9-7 1-8 12-8 14 0 6-4 13 3 9 9 7 3 5 13-3 13-4 7-14 5-15-2-6 4-14-1-11-8-6 1-8-5-3-8Z" />
        <path d="M14 58h36" className="crop-icon__ground" />
      </svg>
    );
  }

  if (kind === "potato") {
    return (
      <svg className="crop-icon" viewBox="0 0 64 64" role="img" aria-label="Potato crop illustration">
        <path d="M32 38V19M32 27 21 20M32 29l11-9" />
        <path d="M19 19c-6-4-3-11 3-10 3-6 11-2 9 3 5 5 0 10-5 8M40 20c-5-5 0-11 5-8 5-4 10 2 6 6 1 7-6 8-10 3" />
        <path d="M18 42c5-6 10-4 13-1 4-5 10-4 13 1 3 6-3 11-10 9-6 4-14 0-16-4-1-2-1-4 0-5Z" className="crop-icon__root" />
        <path d="M14 56h36" className="crop-icon__ground" />
      </svg>
    );
  }

  if (kind === "sugarcane") {
    return (
      <svg className="crop-icon" viewBox="0 0 64 64" role="img" aria-label="Sugarcane crop illustration">
        <path d="M25 57 30 12M39 57 35 15M28 28l-9-8M29 21l11-9M36 34l11-8M37 45l-10 6" />
        <path d="M24 28h10M22 42h10M36 31h9M37 44h8" className="crop-icon__grain" />
        <path d="M14 58h36" className="crop-icon__ground" />
      </svg>
    );
  }

  return (
    <svg className="crop-icon" viewBox="0 0 64 64" role="img" aria-label={`${crop} crop illustration`}>
      <path d="M32 57V21M32 39 20 30M32 34l12-10M32 47 19 43" />
      <path d="M20 30c-7 0-9-6-9-6 6-3 12 0 13 5M44 24c6-2 10-7 10-7-7-3-13 1-13 7M19 43c-7-1-9-6-9-6 6-3 12 0 13 5" />
      <path d="M14 58h36" className="crop-icon__ground" />
    </svg>
  );
}
