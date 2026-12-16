package com.hostelmanagement.common.scheduling;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Entry point for scheduled jobs: only one instance runs a job at a time. The transaction, when asked for, starts
 * and commits while the lock is held, so the next holder always sees the finished work.
 */
@Component
@RequiredArgsConstructor
public class LockedJob {

    private final DbJobLock lock;
    private final PlatformTransactionManager transactions;

    public void run(String name, Runnable job) {
        lock.runExclusive(name, () -> {
            job.run();
            return null;
        });
    }

    public void runInTransaction(String name, Runnable job) {
        run(name, () -> new TransactionTemplate(transactions).executeWithoutResult(status -> job.run()));
    }
}
