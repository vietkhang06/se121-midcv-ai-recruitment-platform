package com.platform.recruitment.job;

import java.math.BigDecimal;
import java.util.Objects;

public final class JobCompensation {

    private JobCompensation() {}

    public enum Period { HOUR, DAY, MONTH, YEAR }

    public enum Basis { GROSS, NET, UNSPECIFIED }

    public enum Mode {
        UNDISCLOSED, NEGOTIABLE, FIXED, RANGE, FROM, UP_TO, STIPEND;

        boolean accepts(BigDecimal min, BigDecimal max) {
            return switch (this) {
                case UNDISCLOSED, NEGOTIABLE -> min == null && max == null;
                case FIXED, STIPEND -> min != null && max != null && min.compareTo(max) == 0;
                case RANGE -> min != null && max != null && min.compareTo(max) < 0;
                case FROM -> min != null && max == null;
                case UP_TO -> min == null && max != null;
            };
        }
    }

    static Mode mode(Job job) {
        if (job.getSalaryMode() != null) return job.getSalaryMode();
        if (Boolean.TRUE.equals(job.getSalaryNegotiable())) return Mode.NEGOTIABLE;
        BigDecimal min = job.getMinSalary();
        BigDecimal max = job.getMaxSalary();
        if (min == null) return max == null ? Mode.UNDISCLOSED : Mode.UP_TO;
        if (max == null) return Mode.FROM;
        return min.compareTo(max) == 0 ? Mode.FIXED : Mode.RANGE;
    }

    static boolean negotiable(CreateJobRequest request) {
        return request.getSalaryMode() == null
                ? Boolean.TRUE.equals(request.getSalaryNegotiable())
                : request.getSalaryMode() == Mode.NEGOTIABLE;
    }

    static boolean sameLegacyAmounts(Job job, CreateJobRequest request) {
        return equalAmount(job.getMinSalary(), request.getMinSalary())
                && equalAmount(job.getMaxSalary(), request.getMaxSalary())
                && Boolean.TRUE.equals(job.getSalaryNegotiable()) == negotiable(request)
                && Objects.equals(job.getSalaryCurrency(), Objects.requireNonNullElse(request.getSalaryCurrency(), "VND"));
    }

    private static boolean equalAmount(BigDecimal first, BigDecimal second) {
        return first == null ? second == null : second != null && first.compareTo(second) == 0;
    }

    static Period period(CreateJobRequest request) {
        return Objects.requireNonNullElse(request.getSalaryPeriod(), Period.MONTH);
    }

    static Basis basis(CreateJobRequest request) {
        return Objects.requireNonNullElse(request.getSalaryBasis(), Basis.UNSPECIFIED);
    }
}
