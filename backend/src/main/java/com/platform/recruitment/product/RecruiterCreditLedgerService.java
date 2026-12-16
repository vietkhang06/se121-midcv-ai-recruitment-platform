package com.platform.recruitment.product;

import com.platform.recruitment.common.CustomException;
import com.platform.recruitment.common.ErrorCode;
import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Lot-based credit ledger enforcing promotional expiration (FEFO) and protecting
 * paid balances from administrative revocation.
 */
@Service
@RequiredArgsConstructor
public class RecruiterCreditLedgerService {
  private final JdbcTemplate db;

  public record WalletSummary(int availableCredits, int expiredPendingCredits, Object nextExpiryAt) {}

  public record BalanceTransition(int balanceBefore, int balanceAfter) {}

  public int lockAndSyncAvailableCredits(UUID companyId, UUID actorId) {
    db.update(
        "INSERT INTO recruiter_wallets(company_id) VALUES (?) ON CONFLICT DO NOTHING", companyId);
    Integer walletCredits =
        db.queryForObject(
            "SELECT credits FROM recruiter_wallets WHERE company_id=? FOR UPDATE",
            Integer.class,
            companyId);
    int currentWallet = walletCredits == null ? 0 : walletCredits;

    List<Map<String, Object>> expiredLots =
        db.queryForList(
            "SELECT id, remaining_amount FROM recruiter_credit_lots"
                + " WHERE company_id=? AND remaining_amount > 0"
                + " AND expires_at IS NOT NULL AND expires_at <= now()"
                + " FOR UPDATE",
            companyId);
    int expiredTotal = 0;
    for (Map<String, Object> lot : expiredLots) {
      int rem = ((Number) lot.get("remaining_amount")).intValue();
      expiredTotal += rem;
      db.update("UPDATE recruiter_credit_lots SET remaining_amount=0 WHERE id=?", lot.get("id"));
    }

    Integer activeLotsSum =
        db.queryForObject(
            "SELECT coalesce(sum(remaining_amount), 0) FROM recruiter_credit_lots"
                + " WHERE company_id=? AND remaining_amount > 0"
                + " AND (expires_at IS NULL OR expires_at > now())",
            Integer.class,
            companyId);
    int activeTotal = activeLotsSum == null ? 0 : activeLotsSum;

    // Preserve legacy wallets that existed before lot tracking if no lots exist yet.
    Integer totalLotsCount =
        db.queryForObject(
            "SELECT count(*) FROM recruiter_credit_lots WHERE company_id=?",
            Integer.class,
            companyId);
    if ((totalLotsCount == null || totalLotsCount == 0) && currentWallet > 0) {
      activeTotal = currentWallet;
    }

    if (expiredTotal > 0) {
      int afterExpiry = Math.max(0, activeTotal);
      int beforeExpiry = Math.max(currentWallet, afterExpiry + expiredTotal);
      db.update(
          "INSERT INTO recruiter_credit_transactions"
              + "(id,company_id,actor_id,delta,balance_before,balance_after,transaction_type,reason)"
              + " VALUES (?,?,?,?,?,?,?,?)",
          UUID.randomUUID(),
          companyId,
          actorId,
          -expiredTotal,
          beforeExpiry,
          afterExpiry,
          "CREDIT_EXPIRED",
          "Credit khuyến mãi hết hạn tự động");
      db.update("UPDATE recruiter_wallets SET credits=? WHERE company_id=?", afterExpiry, companyId);
      return afterExpiry;
    }

    if (currentWallet != activeTotal) {
      db.update("UPDATE recruiter_wallets SET credits=? WHERE company_id=?", activeTotal, companyId);
    }
    return activeTotal;
  }

  public BalanceTransition grantCredits(
      UUID txId,
      UUID companyId,
      UUID actorId,
      int amount,
      String txType,
      OffsetDateTime expiresAt,
      String reason) {
    int before = lockAndSyncAvailableCredits(companyId, actorId);
    int after;
    try {
      after = Math.addExact(before, amount);
    } catch (ArithmeticException ex) {
      throw new CustomException(
          ErrorCode.VALIDATION_ERROR, "Số dư credit vượt quá giới hạn cho phép.");
    }
    Timestamp expTs = expiresAt == null ? null : Timestamp.from(expiresAt.toInstant());
    db.update("UPDATE recruiter_wallets SET credits=? WHERE company_id=?", after, companyId);
    db.update(
        "INSERT INTO recruiter_credit_transactions"
            + "(id,company_id,actor_id,delta,balance_before,balance_after,transaction_type,"
            + "expires_at,reason) VALUES (?,?,?,?,?,?,?,?,?)",
        txId,
        companyId,
        actorId,
        amount,
        before,
        after,
        txType,
        expTs,
        reason);
    db.update(
        "INSERT INTO recruiter_credit_lots"
            + "(id,company_id,source_tx_id,lot_type,original_amount,remaining_amount,expires_at)"
            + " VALUES (?,?,?,?,?,?,?)",
        UUID.randomUUID(),
        companyId,
        txId,
        txType,
        amount,
        amount,
        expTs);
    return new BalanceTransition(before, after);
  }

  public BalanceTransition revokePromotionalCredits(
      UUID txId, UUID companyId, UUID actorId, int amountNegative, String reason) {
    int before = lockAndSyncAvailableCredits(companyId, actorId);
    int toRevoke = Math.abs(amountNegative);
    if (toRevoke <= 0 || before < toRevoke) {
      throw new CustomException(
          ErrorCode.VALIDATION_ERROR,
          "Số dư credit không đủ để thu hồi (không cho phép số dư âm).");
    }

    List<Map<String, Object>> revocableLots =
        db.queryForList(
            "SELECT id, remaining_amount FROM recruiter_credit_lots"
                + " WHERE company_id=? AND remaining_amount > 0"
                + " AND lot_type <> 'PAYMENT_TOPUP'"
                + " AND (expires_at IS NULL OR expires_at > now())"
                + " ORDER BY expires_at ASC NULLS LAST, created_at ASC, id ASC FOR UPDATE",
            companyId);
    int revocableSum =
        revocableLots.stream()
            .mapToInt(r -> ((Number) r.get("remaining_amount")).intValue())
            .sum();

    // Support legacy pre-lot wallets that have no lot rows yet.
    Integer anyLots =
        db.queryForObject(
            "SELECT count(*) FROM recruiter_credit_lots WHERE company_id=?",
            Integer.class,
            companyId);
    if (anyLots != null && anyLots > 0 && revocableSum < toRevoke) {
      throw new CustomException(
          ErrorCode.VALIDATION_ERROR,
          "Chỉ có thể thu hồi tối đa "
              + revocableSum
              + " credit từ nguồn cấp thử nghiệm/khuyến mãi; không được thu hồi số dư đã thanh toán.");
    }

    int left = toRevoke;
    for (Map<String, Object> lot : revocableLots) {
      if (left == 0) break;
      int rem = ((Number) lot.get("remaining_amount")).intValue();
      int take = Math.min(rem, left);
      db.update(
          "UPDATE recruiter_credit_lots SET remaining_amount=? WHERE id=?",
          rem - take,
          lot.get("id"));
      left -= take;
    }

    int after = before - toRevoke;
    db.update("UPDATE recruiter_wallets SET credits=? WHERE company_id=?", after, companyId);
    db.update(
        "INSERT INTO recruiter_credit_transactions"
            + "(id,company_id,actor_id,delta,balance_before,balance_after,transaction_type,reason)"
            + " VALUES (?,?,?,?,?,?,?,?)",
        txId,
        companyId,
        actorId,
        -toRevoke,
        before,
        after,
        "ADMIN_REVOKE",
        reason);
    return new BalanceTransition(before, after);
  }

  public BalanceTransition consumeCreditsFefo(
      UUID txId,
      UUID companyId,
      UUID actorId,
      int cost,
      String packageCode,
      UUID jobId,
      String reason) {
    int before = lockAndSyncAvailableCredits(companyId, actorId);
    if (before < cost) {
      throw new CustomException(
          ErrorCode.VALIDATION_ERROR,
          "Không đủ credit khả dụng. Liên hệ quản trị viên để cấp credit; credit hết hạn không"
              + " được sử dụng.");
    }

    List<Map<String, Object>> activeLots =
        db.queryForList(
            "SELECT id, remaining_amount FROM recruiter_credit_lots"
                + " WHERE company_id=? AND remaining_amount > 0"
                + " AND (expires_at IS NULL OR expires_at > now())"
                + " ORDER BY expires_at ASC NULLS LAST, created_at ASC, id ASC FOR UPDATE",
            companyId);
    int left = cost;
    for (Map<String, Object> lot : activeLots) {
      if (left == 0) break;
      int rem = ((Number) lot.get("remaining_amount")).intValue();
      int take = Math.min(rem, left);
      db.update(
          "UPDATE recruiter_credit_lots SET remaining_amount=? WHERE id=?",
          rem - take,
          lot.get("id"));
      left -= take;
    }

    int after = before - cost;
    db.update("UPDATE recruiter_wallets SET credits=? WHERE company_id=?", after, companyId);
    db.update(
        "INSERT INTO recruiter_credit_transactions"
            + "(id,company_id,actor_id,delta,balance_before,balance_after,package_code,job_id,"
            + "transaction_type,reason) VALUES (?,?,?,?,?,?,?,?,?,?)",
        txId,
        companyId,
        actorId,
        -cost,
        before,
        after,
        packageCode,
        jobId,
        "JD_SERVICE_PURCHASE",
        reason);
    return new BalanceTransition(before, after);
  }

  public WalletSummary readSummary(UUID companyId) {
    Integer totalLots =
        db.queryForObject(
            "SELECT count(*) FROM recruiter_credit_lots WHERE company_id=?",
            Integer.class,
            companyId);
    if (totalLots == null || totalLots == 0) {
      Integer legacy =
          db.query(
              "SELECT credits FROM recruiter_wallets WHERE company_id=?",
              rs -> rs.next() ? rs.getInt(1) : 0,
              companyId);
      return new WalletSummary(legacy == null ? 0 : legacy, 0, null);
    }
    var row =
        db.queryForMap(
            "SELECT"
                + " coalesce(sum(CASE WHEN expires_at IS NULL OR expires_at > now() THEN"
                + " remaining_amount ELSE 0 END), 0) AS available_credits,"
                + " coalesce(sum(CASE WHEN expires_at IS NOT NULL AND expires_at <= now() THEN"
                + " remaining_amount ELSE 0 END), 0) AS expired_credits,"
                + " min(CASE WHEN remaining_amount > 0 AND expires_at > now() THEN expires_at"
                + " END) AS next_expiry_at"
                + " FROM recruiter_credit_lots WHERE company_id=?",
            companyId);
    return new WalletSummary(
        ((Number) row.get("available_credits")).intValue(),
        ((Number) row.get("expired_credits")).intValue(),
        row.get("next_expiry_at"));
  }
}
