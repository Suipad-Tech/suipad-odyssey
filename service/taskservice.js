import {getConnection, releaseConnection} from "./db.js";
import {checkHasJoinTgGroup} from "./tgbot.js";
import {checkHasJoinDcServer} from "./discordService.js";

async function queryTask(taskId){
    let connection;
    try{
        connection=await getConnection();
        let [results,]=await connection.query("select * from task_info where id=?",taskId);
        if (results.length>0){
            const step=results[0].step;
            const jobId=results[0].job_id;
            return {step,jobId};
        }
    }finally {
        if (connection){
            releaseConnection(connection);
        }
    }
    return {step:0,jobId:""};
}

async function queryTaskProgress(jobId,walletAddress){
    let connection;
    try {
        connection=await getConnection();
        let [results,]=await connection.query("select * from task_progress where wallet_address=? and job_id=?",[walletAddress,jobId]);
        if (results.length>0){
            const progressstr=results[0].progress;
            let progress=[];
            let step=0;
            if (progressstr){
                progress=JSON.parse(progressstr);
                step=progress.length;
            }
            progress[step]=await autoUpdateTask(step + 1, jobId, walletAddress);
            return progress;
        }
    }finally {
        if (connection){
            releaseConnection(connection);
        }
    }
    return [];
}
async function autoUpdateTask(step,jobId,walletAddress){
    let connection;
    try{
        console.log("autoUpdateTask: ",step," ",jobId," ",walletAddress);
        connection=await getConnection();
        let [results,]=await connection.query("select * from task_info where job_id=? and step=?",[jobId,step]);
        if (results.length>0){
            const type=results[0].task_type;
            if (type==="connect_twitter"){
                // console.log("auto check connect_twitter");
                [results,]=await connection.query("select * from users where wallet_address=?",[walletAddress]);
                if (results.length>0 && results[0].twitter_id){
                    await finishByStep(step,jobId,walletAddress);
                    return 1;
                }
            }else if (type==="join_tg_group"){
                const groupId=results[0].extend_content;
                const joinResult=await checkHasJoinTgGroup(walletAddress,groupId);
                if (joinResult===1){
                    await finishByStep(step,jobId,walletAddress);
                }
                return joinResult;
            }else if (type==="join_dc_group"){
                const groupId=results[0].extend_content;
                const joinResult=await checkHasJoinDcServer(walletAddress,groupId);
                if (joinResult===1){
                    await finishByStep(step,jobId,walletAddress);
                }
                return joinResult;
            }
        }
    }finally {
        if (connection){
            releaseConnection(connection);
        }
    }
    return 0;
}

async function finishTask(taskId,walletAddress){
    let connection;
    try{
        connection=await getConnection();
        const taskInfo=await queryTask(taskId);
        if (taskInfo.jobId){
            const step=taskInfo.step;
            let [results,]=await connection.query("select * from task_progress where wallet_address=? and job_id=?",[walletAddress,taskInfo.jobId]);
            if (step===1){
                if (results.length>0){
                    console.log("step has finish");
                }else {
                    const progress=[];
                    progress[step-1]=1;
                    await connection.query("insert into task_progress(wallet_address,job_id,progress)values(?,?,?)",[walletAddress,taskInfo.jobId,JSON.stringify(progress)]);
                    return true;
                }
            }else if (step>1){
                if (results.length===0){
                    console.log("please finish task step by step");
                }else {
                    const progressstr=results[0].progress;
                    const progress=JSON.parse(progressstr);
                    if (progress.length+1!==step){
                        console.log("please finish  task step by step");
                    }
                    progress[step-1]=1;
                    await connection.query("update task_progress set progress=? where wallet_address=? and progress=?",[JSON.stringify(progress),walletAddress,progressstr]);
                    return true;
                }
            }
        }
    }finally {
        if (connection){
            releaseConnection(connection);
        }
    }
    return false;
}

async function finishByStep(step,jobId,walletAddress){
    let connection;
    try{
        connection=await getConnection();
        let [results,]=await connection.query("select * from task_progress where wallet_address=? and job_id=?",[walletAddress,jobId]);
        if (step===1){
            if (results.length>0){
                console.log("step has finish");
            }else {
                const progress=[];
                progress[step-1]=1;
                await connection.query("insert into task_progress(wallet_address,job_id,progress)values(?,?,?)",[walletAddress,jobId,JSON.stringify(progress)]);
                return true;
            }
        }else if (step>1){
            if (results.length===0){
                console.log("please finish task step by step");
            }else {
                const progressstr=results[0].progress;
                const progress=JSON.parse(progressstr);
                if (progress.length+1!==step){
                    console.log("please finish  task step by step");
                }
                progress[step-1]=1;
                console.log("update step 2:",JSON.stringify(progress));
                await connection.query("update task_progress set progress=? where wallet_address=? and progress=?",[JSON.stringify(progress),walletAddress,progressstr]);
            }
        }
    }finally {
        if (connection){
            releaseConnection(connection);
        }
    }
    return false;
}

export {finishTask,queryTaskProgress}// update api handler
// improve error message
// improve readability
// update config
