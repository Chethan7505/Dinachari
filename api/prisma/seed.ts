// Phase 1A seed script: no default user records are seeded.
// User and UserProfile rows are created dynamically on first Google OIDC login.
async function main() {
  console.log("Seed complete: no static records required for Phase 1A.");
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
