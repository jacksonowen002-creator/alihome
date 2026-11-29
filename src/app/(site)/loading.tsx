export default function Loading() {
  return (
    <div className="min-h-screen bg-sand px-6 py-16">
      <div className="mx-auto max-w-[1180px] animate-pulse space-y-4">
        <div className="h-10 w-48 rounded-full bg-white" />
        <div className="h-64 rounded-[28px] bg-white" />
        <div className="grid grid-cols-3 gap-3">
          <div className="h-28 rounded-card bg-white" />
          <div className="h-28 rounded-card bg-white" />
          <div className="h-28 rounded-card bg-white" />
        </div>
      </div>
    </div>
  );
}
