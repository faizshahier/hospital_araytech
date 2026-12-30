import { HttpStatus, Injectable } from "@nestjs/common";
import { OWN_PATIENT_APPOINTMENT_STATUSES, PERMISSIONS } from "@arya-hms/shared";
import type { Prisma } from "@arya-hms/db";
import { AppError } from "../common/app-error";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";

/** Matches no doctor: a user with patients.read_own but no doctor profile sees no patients. */
const NO_DOCTOR = "00000000-0000-0000-0000-000000000000";

/**
 * "Own patients" rule for doctors.
 *
 * A user with `patients.read` sees every patient. Anyone else (the doctor role has `patients.read_own`)
 * sees only patients who booked with the doctor linked to their account (confirmed, checked in or
 * completed appointments) or who have a visit with that doctor. Medical data follows the same rule,
 * and a doctor writes only on their own visits.
 */
@Injectable()
export class PatientAccess {
  constructor(private readonly prisma: PrismaService) {}

  private readonly cache = new WeakMap<AuthUser, Promise<string | null>>();

  /** null = no restriction; otherwise the doctor whose patients the user may see. */
  ownDoctorId(user: AuthUser): Promise<string | null> {
    if (user.permissions.has(PERMISSIONS.PATIENTS_READ)) return Promise.resolve(null);
    let found = this.cache.get(user);
    if (!found) {
      found = this.prisma.db.doctor.findFirst({ where: { userId: user.id }, select: { id: true } }).then((d) => d?.id ?? NO_DOCTOR);
      this.cache.set(user, found);
    }
    return found;
  }

  /** Patients of one doctor. */
  static patientsOf(doctorId: string): Prisma.PatientWhereInput {
    return {
      OR: [
        { appointments: { some: { doctorId, deletedAt: null, status: { in: [...OWN_PATIENT_APPOINTMENT_STATUSES] } } } },
        { visits: { some: { consultantDoctorId: doctorId } } },
      ],
    };
  }

  /** Extra filter for patient queries, or null when the user sees everyone. */
  async patientFilter(user: AuthUser): Promise<Prisma.PatientWhereInput | null> {
    const doctorId = await this.ownDoctorId(user);
    return doctorId ? PatientAccess.patientsOf(doctorId) : null;
  }

  /** 404 when the patient does not exist or is not one of the user's patients. */
  async assertPatient(user: AuthUser, patientId: string): Promise<void> {
    const filter = await this.patientFilter(user);
    const found = await this.prisma.db.patient.findFirst({ where: { id: patientId, ...(filter ?? {}) }, select: { id: true } });
    if (!found) throw AppError.notFound();
  }

  /** A restricted doctor may write only where they are the doctor (visit consultant, prescription or record author). */
  async assertOwnDoctor(user: AuthUser, doctorId: string | null): Promise<void> {
    const own = await this.ownDoctorId(user);
    if (own && own !== doctorId) throw new AppError("NOT_YOUR_PATIENT", HttpStatus.FORBIDDEN);
  }
}
