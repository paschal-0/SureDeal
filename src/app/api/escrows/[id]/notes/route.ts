import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifyUsers } from "@/lib/notifications";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { createEscrowNoteSchema } from "@/lib/validations";

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

async function getAuthorizedEscrow(escrowId: string, userId: string, role?: string) {
  const escrow = await db.escrow.findUnique({
    where: { id: escrowId },
    select: {
      id: true,
      title: true,
      buyerId: true,
      sellerId: true,
    },
  });

  if (!escrow) {
    return { error: NextResponse.json({ error: "Escrow not found" }, { status: 404 }) };
  }

  const isParty = escrow.buyerId === userId || escrow.sellerId === userId;
  const isAdmin = hasAdminPermission(role, "ESCROW_GLOBAL_READ");
  if (!isParty && !isAdmin) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  return { escrow };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const authorization = await getAuthorizedEscrow(id, session.user.id, session.user.role);
    if (authorization.error) {
      return authorization.error;
    }

    const { searchParams } = new URL(req.url);
    const rawPage = Number.parseInt(searchParams.get("page") || "1", 10);
    const rawLimit = Number.parseInt(searchParams.get("limit") || `${DEFAULT_PAGE_SIZE}`, 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(rawLimit, MAX_PAGE_SIZE)
        : DEFAULT_PAGE_SIZE;
    const skip = (page - 1) * limit;

    const [notes, total] = await Promise.all([
      db.escrowNote.findMany({
        where: { escrowId: id },
        include: {
          author: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      db.escrowNote.count({ where: { escrowId: id } }),
    ]);

    return NextResponse.json({
      notes,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    console.error("Get escrow notes error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const authorization = await getAuthorizedEscrow(id, session.user.id, session.user.role);
    if (authorization.error) {
      return authorization.error;
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `escrow:notes:create:${id}:${session.user.id}:${ip}`,
      limit: 20,
      windowMs: 15 * 60 * 1000,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many note submissions. Please wait and try again." },
        {
          status: 429,
          headers: {
            "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
          },
        }
      );
    }

    const body = await req.json();
    const parsed = createEscrowNoteSchema.parse(body);

    const note = await db.escrowNote.create({
      data: {
        escrowId: id,
        authorId: session.user.id,
        content: parsed.content.trim(),
      },
      include: {
        author: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    const escrow = authorization.escrow;
    const recipients = [escrow.buyerId, escrow.sellerId].filter(
      (userId, index, arr) => userId !== session.user.id && arr.indexOf(userId) === index
    );

    if (recipients.length > 0) {
      await notifyUsers(
        recipients.map((userId) => ({
          userId,
          type: "SYSTEM",
          title: "New escrow note",
          message: `A new note was added to escrow \"${escrow.title}\".`,
          link: `/dashboard/escrows/${escrow.id}`,
          metadata: {
            escrowId: escrow.id,
            noteId: note.id,
          },
        }))
      );
    }

    return NextResponse.json({ note }, { status: 201 });
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === "ZodError") {
        return NextResponse.json(
          { error: "Validation failed", details: error },
          { status: 400 }
        );
      }

      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    console.error("Create escrow note error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

