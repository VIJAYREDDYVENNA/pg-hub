package com.hostelmanagement.notification.push;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.SyncTaskExecutor;
import org.springframework.core.task.TaskExecutor;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.util.concurrent.ThreadPoolExecutor;

@Configuration
public class PushConfig {

    @Bean
    public PushProvider pushProvider(@Value("${app.push.mode:MOCK}") String mode,
                                     @Value("${app.push.expo-url:https://exp.host/--/api/v2}") String url,
                                     @Value("${app.push.expo-access-token:}") String accessToken) {
        return "EXPO".equalsIgnoreCase(mode) ? new ExpoPushProvider(url, accessToken) : new MockPushProvider();
    }

    /** Push is sent off the request thread. Tests set app.push.async=false. */
    @Bean(name = "pushExecutor")
    public TaskExecutor pushExecutor(@Value("${app.push.async:true}") boolean async) {
        if (!async) {
            return new SyncTaskExecutor();
        }
        ThreadPoolTaskExecutor ex = new ThreadPoolTaskExecutor();
        ex.setCorePoolSize(2);
        ex.setQueueCapacity(500);
        ex.setThreadNamePrefix("push-");
        ex.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardOldestPolicy());
        ex.setWaitForTasksToCompleteOnShutdown(true);
        ex.setAwaitTerminationSeconds(15);
        return ex;
    }
}
