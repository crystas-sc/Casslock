export default function BrandCrest({ size = "md" }: { size?: "sm" | "md" }) {
  const dim = size === "sm" ? "w-9 h-9" : "w-10 h-10";
  return (
    <div className={`${dim} crest-frame`}>
      <img
        src="/logo.jpg"
        alt="Casslock"
        className="w-full h-full object-cover chamfer-crest block"
        style={{ backgroundColor: "#0d120f" }}
      />
    </div>
  );
}
