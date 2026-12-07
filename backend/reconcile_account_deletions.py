"""Safely retry cleanup for accounts already removed from Firebase Authentication."""

from main import reconcile_completed_account_deletions


if __name__ == "__main__":
    result = reconcile_completed_account_deletions()
    print(
        "Account deletion reconciliation: "
        f"{result['reconciled']} reconciled, "
        f"{result['skipped']} skipped, "
        f"{result['failed']} failed."
    )
