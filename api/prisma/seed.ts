import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import { DEFAULT_EXERCISES } from "../src/domain/workouts.js";
import { SEED_FOODS, SEED_NUTRIENTS } from "./seedFoodsData.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const seedUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!seedUrl) {
  throw new Error("DIRECT_URL (owner role) or DATABASE_URL must be set to run seed.");
}

const prisma = new PrismaClient({
  datasources: { db: { url: seedUrl } },
});

async function main() {
  for (const nutrient of SEED_NUTRIENTS) {
    await prisma.nutrient.upsert({
      where: { key: nutrient.key },
      update: {
        name: nutrient.name,
        unit: nutrient.unit,
        kind: nutrient.kind,
      },
      create: nutrient,
    });
  }

  let created = 0;
  let updated = 0;

  for (const item of SEED_FOODS) {
    const existing = await prisma.food.findFirst({
      where: {
        ownerUserId: null,
        name: item.name,
      },
      select: { id: true },
    });

    const nutrientCreates = Object.entries(item.nutrients).map(
      ([nutrientKey, amountPer100]) => ({
        nutrientKey,
        amountPer100,
      })
    );

    if (existing) {
      await prisma.food.update({
        where: { id: existing.id },
        data: {
          aliases: item.aliases,
          category: item.category,
          dietType: item.dietType,
          basis: item.basis,
          requiresCooking: item.requiresCooking ?? false,
          notes: item.notes ?? null,
          isActive: true,
          nutrition: {
            upsert: {
              update: {
                reference: item.reference,
                confidence: item.confidence,
                notes: item.notes ?? null,
              },
              create: {
                reference: item.reference,
                confidence: item.confidence,
                notes: item.notes ?? null,
              },
            },
          },
          nutrients: {
            deleteMany: {},
            create: nutrientCreates,
          },
          servings: {
            deleteMany: {},
            create: item.servings.map((s) => ({
              label: s.label,
              amountInBasis: s.amountInBasis,
              isDefault: Boolean(s.isDefault),
            })),
          },
        },
      });
      updated += 1;
    } else {
      await prisma.food.create({
        data: {
          ownerUserId: null,
          name: item.name,
          aliases: item.aliases,
          category: item.category,
          dietType: item.dietType,
          basis: item.basis,
          requiresCooking: item.requiresCooking ?? false,
          notes: item.notes ?? null,
          isActive: true,
          nutrition: {
            create: {
              reference: item.reference,
              confidence: item.confidence,
              notes: item.notes ?? null,
            },
          },
          nutrients: {
            create: nutrientCreates,
          },
          servings: {
            create: item.servings.map((s) => ({
              label: s.label,
              amountInBasis: s.amountInBasis,
              isDefault: Boolean(s.isDefault),
            })),
          },
        },
      });
      created += 1;
    }
  }

  let exercisesSeeded = 0;
  for (const ex of DEFAULT_EXERCISES) {
    const existingEx = await prisma.exercise.findFirst({
      where: { ownerUserId: null, name: ex.name },
      select: { id: true },
    });
    if (!existingEx) {
      await prisma.exercise.create({
        data: {
          ownerUserId: null,
          name: ex.name,
          category: ex.category,
          muscleGroup: ex.muscleGroup,
          equipment: ex.equipment,
          description: ex.description,
          metricType: ex.metricType,
          isCustom: false,
          isActive: true,
        },
      });
      exercisesSeeded += 1;
    }
  }

  console.log(
    `Seed complete: ${SEED_NUTRIENTS.length} nutrients, ${created} foods created, ${updated} foods updated, ${exercisesSeeded} exercises seeded.`
  );
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
